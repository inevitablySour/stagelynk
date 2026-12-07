import type Stripe from "stripe";
import { prisma } from "@/lib/db";
import { stripe, toMinorUnits, fromMinorUnits } from "@/lib/stripe";
import { refundCharge } from "@/lib/booking-escrow";
import { combineEventDateAndEndTime } from "@/lib/event-datetime";
import { writeAuditLog } from "@/lib/audit-log";
import { getLogger } from "@/lib/logger";

const log = getLogger("bank-payments");
const HOUR = 60 * 60 * 1000;

/**
 * "Pay by bank" lets a client pay with iDEAL (Dutch banks) or Bancontact
 * (Belgian banks) instead of a card. These are push payments: the client
 * approves them in their own banking app, so they cannot be disputed later the
 * way a card payment can. They cannot be held and captured later either, so the
 * client pays AFTER the creator accepts, within a deadline.
 *
 * The whole feature stays switched off until BANK_PAYMENTS_ENABLED=true, so it
 * can ship before Stripe's account supports these methods.
 */
type Env = Record<string, string | undefined>;
export const BANK_PAYMENT_METHODS = ["ideal", "bancontact"] as const;
export type BankPaymentMethod = (typeof BANK_PAYMENT_METHODS)[number];

/** How long a client has to pay after the creator accepts. */
export const BANK_PAYMENT_WINDOW_MS = 72 * HOUR;
/** A booking this close to the event can't be paid by bank (the payment needs time). */
export const BANK_MIN_LEAD_MS = 72 * HOUR;
/** The payment must be in this long before the event starts. */
export const BANK_DEADLINE_BEFORE_EVENT_MS = 24 * HOUR;
/** The client gets a reminder this long before the deadline. */
export const BANK_REMINDER_LEAD_MS = 24 * HOUR;

export function bankPaymentsEnabled(env: Env = process.env) {
  return env.BANK_PAYMENTS_ENABLED === "true";
}

/** Methods switched on for this account, from BANK_PAYMENT_METHODS (comma separated, default both). */
export function enabledBankMethods(env: Env = process.env): BankPaymentMethod[] {
  const wanted = (env.BANK_PAYMENT_METHODS ?? BANK_PAYMENT_METHODS.join(",")).split(",").map((m) => m.trim());
  return BANK_PAYMENT_METHODS.filter((method) => wanted.includes(method));
}

/** Smallest agreed fee that offers pay by bank. 0 offers it on every booking. */
export function bankMinimumFee(env: Env = process.env) {
  const value = Number(env.BANK_PAYMENTS_MIN_FEE ?? 0);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

export interface BankOfferInput {
  fee: number;
  currency: string;
  structure: "full_sum" | "deposit_balance" | "milestone";
  eventStart: Date;
}

/** Whether pay by bank can be used for a booking, and if not, why. */
export function bankPaymentOffer(input: BankOfferInput, now = new Date(), env: Env = process.env):
  | { available: true; methods: BankPaymentMethod[] }
  | { available: false; reason: "disabled" | "currency" | "structure" | "amount" | "too_soon" } {
  const methods = enabledBankMethods(env);
  if (!bankPaymentsEnabled(env) || methods.length === 0) return { available: false, reason: "disabled" };
  if (input.currency.toUpperCase() !== "EUR") return { available: false, reason: "currency" };
  // A bank payment can't be charged again later without the client, so a deposit's balance or a milestone can't follow it.
  if (input.structure !== "full_sum") return { available: false, reason: "structure" };
  if (input.fee < bankMinimumFee(env)) return { available: false, reason: "amount" };
  if (input.eventStart.getTime() - now.getTime() < BANK_MIN_LEAD_MS) return { available: false, reason: "too_soon" };
  return { available: true, methods };
}

/** The last moment the client can pay after the creator accepts at `acceptedAt`. */
export function bankPaymentDeadline(acceptedAt: Date, eventStart: Date) {
  return new Date(Math.min(acceptedAt.getTime() + BANK_PAYMENT_WINDOW_MS, eventStart.getTime() - BANK_DEADLINE_BEFORE_EVENT_MS));
}

type BankBooking = {
  id: string;
  status: string;
  paymentStatus: string;
  paymentMethodKind: string;
  paymentDueAt: Date | null;
};

/** Whether the client can still pay this booking by bank right now. */
export function canPayByBank(booking: BankBooking, now = new Date()) {
  return booking.paymentMethodKind === "bank"
    && booking.status === "accepted"
    && (booking.paymentStatus === "pending" || booking.paymentStatus === "failed")
    && Boolean(booking.paymentDueAt && booking.paymentDueAt > now);
}

/**
 * Called from the webhook when a bank payment succeeds. Records the charge and
 * marks the booking paid. If the booking was cancelled or expired while the
 * payment was on its way, or the amount is wrong, the money is sent straight
 * back. Safe to call more than once for the same payment.
 */
export async function confirmBankPayment(paymentIntent: Stripe.PaymentIntent) {
  const bookingId = paymentIntent.metadata?.bookingId;
  if (!bookingId) return { outcome: "ignored" as const };

  const booking = await prisma.booking.findUnique({ where: { id: bookingId } });
  if (!booking) return { outcome: "ignored" as const };

  const already = await prisma.marketplaceTransaction.findFirst({ where: { bookingId, providerPaymentId: paymentIntent.id }, select: { id: true } });
  if (already) return { outcome: "already_recorded" as const };

  const amountMatches = paymentIntent.amount === toMinorUnits(booking.totalChargeAmount) && paymentIntent.currency === booking.currency.toLowerCase();
  const stillPayable = booking.paymentMethodKind === "bank" && booking.status === "accepted" && booking.paymentStatus !== "paid" && booking.paymentStatus !== "refunded";
  if (!amountMatches || !stillPayable) {
    await refundCharge(paymentIntent.id, undefined, `bank-return-${paymentIntent.id}`);
    await writeAuditLog({
      event: "bank_payment_returned",
      category: "payment",
      level: "warn",
      targetType: "Booking",
      targetId: bookingId,
      metadata: { paymentIntentId: paymentIntent.id, amount: fromMinorUnits(paymentIntent.amount), reason: amountMatches ? `booking_${booking.status}_${booking.paymentStatus}` : "amount_mismatch" },
    });
    return { outcome: "returned" as const };
  }

  const payoutReleaseAt = new Date(combineEventDateAndEndTime(booking.eventDate, booking.endTime).getTime() + 24 * HOUR);
  await prisma.$transaction(async (tx) => {
    await tx.marketplaceTransaction.create({
      data: {
        bookingId,
        provider: "stripe",
        providerPaymentId: paymentIntent.id,
        transactionType: "full",
        performanceFee: booking.fee,
        platformFeeRate: booking.platformFeeRate,
        platformFeeAmount: booking.platformFeeAmount,
        processorFeeEstimate: booking.processorFeeEstimate,
        totalChargeAmount: booking.totalChargeAmount,
        artistPayoutAmount: booking.netPayoutAmount,
        currency: booking.currency,
        status: "paid",
        paidAt: new Date(),
      },
    });
    await tx.booking.update({
      where: { id: bookingId },
      data: { paymentStatus: "paid", stripePaymentIntentId: paymentIntent.id, paymentDueAt: null, payoutReleaseAt },
    });
  });

  await writeAuditLog({
    event: "bank_payment_succeeded",
    category: "payment",
    level: "info",
    targetType: "Booking",
    targetId: bookingId,
    metadata: { paymentIntentId: paymentIntent.id, method: paymentIntent.payment_method_types?.[0], amount: fromMinorUnits(paymentIntent.amount) },
  });
  return { outcome: "paid" as const };
}

/**
 * Starts (or resumes) the bank payment for a booking and returns what the
 * browser needs to confirm it. An unfinished attempt for the same amount is
 * reused, so a client who comes back to the page doesn't create a pile of
 * abandoned payments.
 */
export async function createBankPaymentIntent(params: { bookingId: string; userId: string; amount: number; currency: string; existingPaymentIntentId?: string | null }) {
  const methods = enabledBankMethods();
  const amount = toMinorUnits(params.amount);
  const currency = params.currency.toLowerCase();

  if (params.existingPaymentIntentId) {
    const existing = await stripe.paymentIntents.retrieve(params.existingPaymentIntentId);
    const sameKind = existing.metadata?.kind === "booking_bank" && existing.metadata.bookingId === params.bookingId;
    if (sameKind && existing.amount === amount && existing.currency === currency && (existing.status === "requires_payment_method" || existing.status === "requires_action")) {
      return { paymentIntent: existing, reused: true };
    }
    if (sameKind && existing.status !== "succeeded" && existing.status !== "processing" && existing.status !== "canceled") {
      await stripe.paymentIntents.cancel(existing.id).catch((err) => log.warn({ err }, "Couldn't cancel an outdated bank payment"));
    }
  }

  const paymentIntent = await stripe.paymentIntents.create(
    {
      amount,
      currency,
      allowed_payment_method_types: methods,
      metadata: { kind: "booking_bank", bookingId: params.bookingId, userId: params.userId },
    },
    { idempotencyKey: `bank-${params.bookingId}-${amount}-${Date.now() - (Date.now() % (10 * 60 * 1000))}` }
  );
  return { paymentIntent, reused: false };
}

export interface ExpiryResult {
  expired: { id: string }[];
  reminded: { id: string }[];
  paidLate: { id: string }[];
}

/**
 * Finds bank-paid bookings whose payment window has run out and cancels them,
 * and reminds clients who are close to the deadline. A payment that is still
 * processing, or already went through without the webhook arriving yet, is
 * never cancelled.
 */
export async function sweepBankPayments(callbacks: {
  onExpired?: (booking: { id: string }) => Promise<void>;
  onReminder?: (booking: { id: string }) => Promise<void>;
}, now = new Date()): Promise<ExpiryResult> {
  const result: ExpiryResult = { expired: [], reminded: [], paidLate: [] };

  const due = await prisma.booking.findMany({
    where: { paymentMethodKind: "bank", status: "accepted", paymentStatus: { in: ["pending", "failed"] }, paymentDueAt: { lte: now } },
    select: { id: true, stripePaymentIntentId: true },
  });
  for (const booking of due) {
    try {
      if (booking.stripePaymentIntentId) {
        const intent = await stripe.paymentIntents.retrieve(booking.stripePaymentIntentId);
        if (intent.status === "processing") continue;
        if (intent.status === "succeeded") {
          await confirmBankPayment(intent);
          result.paidLate.push({ id: booking.id });
          continue;
        }
        if (intent.status !== "canceled") await stripe.paymentIntents.cancel(intent.id);
      }
      const updated = await prisma.booking.updateMany({
        where: { id: booking.id, paymentStatus: { in: ["pending", "failed"] }, status: "accepted" },
        data: { status: "cancelled", paymentStatus: "cancelled", payoutStatus: "cancelled", paymentDueAt: null, cancelledAt: now, cancellationSettledAt: now },
      });
      if (updated.count === 0) continue;
      await writeAuditLog({ event: "bank_payment_expired", category: "payment", level: "info", targetType: "Booking", targetId: booking.id });
      result.expired.push({ id: booking.id });
      await callbacks.onExpired?.(booking);
    } catch (error) {
      log.error({ err: error, bookingId: booking.id }, "Couldn't expire an unpaid bank booking");
    }
  }

  const soon = await prisma.booking.findMany({
    where: {
      paymentMethodKind: "bank", status: "accepted", paymentStatus: { in: ["pending", "failed"] }, paymentReminderSentAt: null,
      paymentDueAt: { gt: now, lte: new Date(now.getTime() + BANK_REMINDER_LEAD_MS) },
    },
    select: { id: true },
  });
  for (const booking of soon) {
    try {
      await prisma.booking.update({ where: { id: booking.id }, data: { paymentReminderSentAt: now } });
      result.reminded.push({ id: booking.id });
      await callbacks.onReminder?.(booking);
    } catch (error) {
      log.error({ err: error, bookingId: booking.id }, "Couldn't send a bank payment reminder");
    }
  }
  return result;
}
