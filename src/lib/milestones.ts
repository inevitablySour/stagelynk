import type Stripe from "stripe";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { stripe, toMinorUnits } from "@/lib/stripe";
import { calculateMarketplaceFees } from "@/lib/marketplace-fees";
import { refundCharge } from "@/lib/booking-escrow";
import { payoutForCharge, refundForRatio, refundableBase } from "@/lib/cancellation-policy";
import { planBookingPayout } from "@/lib/trust-data";
import { OPEN_DISPUTE_STATUSES } from "@/lib/booking-disputes";
import { loadLateContext, lateFeeForMilestone } from "@/lib/lateness";
import { writeAuditLog } from "@/lib/audit-log";
import { sendMilestoneEmail } from "@/lib/email-templates";
import { getLogger } from "@/lib/logger";

const log = getLogger("milestones");
const DAY = 24 * 60 * 60 * 1000;
const round2 = (value: number) => Math.round(value * 100) / 100;

/** The client has this long to fund the first milestone of a new project, and the next one after each approval. */
export const FIRST_FUNDING_WINDOW_MS = 3 * DAY;
export const NEXT_FUNDING_WINDOW_MS = 7 * DAY;

export class MilestoneError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

const bookingInclude = {
  milestones: { orderBy: { order: "asc" } },
  musician: { select: { id: true, userId: true, stageName: true, stripeConnectAccountId: true, stripePayoutsEnabled: true, user: { select: { email: true } } } },
  venue: { select: { id: true, userId: true, venueName: true, user: { select: { email: true } } } },
} satisfies Prisma.BookingInclude;

export async function loadMilestoneBooking(bookingId: string) {
  const booking = await prisma.booking.findUnique({ where: { id: bookingId }, include: bookingInclude });
  if (!booking || booking.paymentStructure !== "milestone") return null;
  return booking;
}
export type MilestoneBooking = NonNullable<Awaited<ReturnType<typeof loadMilestoneBooking>>>;

/** The milestone the client can fund next: the first unfunded one, and only once every earlier one has been approved. */
export function nextFundable(booking: MilestoneBooking) {
  const next = booking.milestones.find((m) => m.status === "pending");
  if (!next) return null;
  const earlierDone = booking.milestones.filter((m) => m.order < next.order).every((m) => m.status === "approved" || m.status === "paid");
  return earlierDone ? next : null;
}

async function assertNoOpenDispute(bookingId: string) {
  if (await prisma.bookingDispute.count({ where: { bookingId, status: { in: OPEN_DISPUTE_STATUSES } } })) throw new MilestoneError("This booking has an open dispute.", 409);
}

/** Step one of funding a milestone: creates the payment the client approves with their bank (3D Secure). */
export async function createFundingIntent(booking: MilestoneBooking, milestoneId: string, userId: string) {
  if (booking.status !== "accepted") throw new MilestoneError("This booking isn't active.");
  await assertNoOpenDispute(booking.id);
  const next = nextFundable(booking);
  if (!next || next.id !== milestoneId) throw new MilestoneError(next ? `Fund "${next.label}" first. Milestones are funded in order, after the one before is approved.` : "There's nothing to fund right now.", 409);
  if (!booking.stripeCustomerId) throw new MilestoneError("No saved card for this booking.");

  let paymentMethod = booking.stripePaymentMethodId;
  if (!paymentMethod) {
    const customer = await stripe.customers.retrieve(booking.stripeCustomerId);
    const method = !customer.deleted ? customer.invoice_settings.default_payment_method : null;
    paymentMethod = typeof method === "string" ? method : method?.id ?? null;
  }
  if (!paymentMethod) throw new MilestoneError("Add a default card in Payment Methods first.");

  const fees = calculateMarketplaceFees(next.amount, { currency: booking.currency, platformFeeRate: booking.platformFeeRate });
  const intent = await stripe.paymentIntents.create({
    amount: toMinorUnits(fees.totalChargeAmount),
    currency: booking.currency.toLowerCase(),
    customer: booking.stripeCustomerId,
    payment_method: paymentMethod,
    automatic_payment_methods: { enabled: true, allow_redirects: "never" },
    payment_method_options: { card: { request_three_d_secure: "any" } },
    metadata: { kind: "milestone_funding", bookingId: booking.id, milestoneId, userId },
  });
  return { clientSecret: intent.client_secret, paymentIntentId: intent.id, amount: fees.totalChargeAmount, currency: booking.currency };
}

/** Step two: the client has authenticated the payment. Verify it and mark the milestone funded. */
export async function confirmFunding(booking: MilestoneBooking, milestoneId: string, userId: string, paymentIntentId: string, now = new Date()) {
  const next = nextFundable(booking);
  if (!next || next.id !== milestoneId) throw new MilestoneError("This milestone can't be funded right now.", 409);
  const fees = calculateMarketplaceFees(next.amount, { currency: booking.currency, platformFeeRate: booking.platformFeeRate });
  const intent = await stripe.paymentIntents.retrieve(paymentIntentId);
  const valid = intent.status === "succeeded" && intent.customer === booking.stripeCustomerId && intent.metadata?.kind === "milestone_funding"
    && intent.metadata.bookingId === booking.id && intent.metadata.milestoneId === milestoneId && intent.metadata.userId === userId
    && intent.amount === toMinorUnits(fees.totalChargeAmount) && intent.currency === booking.currency.toLowerCase();
  if (!valid) throw new MilestoneError("That payment couldn't be verified. Please try again.");
  if (await prisma.marketplaceTransaction.findFirst({ where: { providerPaymentId: intent.id }, select: { id: true } })) throw new MilestoneError("That payment was already used.", 409);

  await prisma.$transaction(async (tx) => {
    const claimed = await tx.bookingMilestone.updateMany({ where: { id: milestoneId, status: "pending" }, data: { status: "funded", fundedAt: now, stripePaymentIntentId: intent.id, fundingDueAt: null } });
    if (!claimed.count) throw new MilestoneError("This milestone has already been funded.", 409);
    await tx.marketplaceTransaction.create({
      data: {
        bookingId: booking.id, provider: "stripe", providerPaymentId: intent.id, transactionType: "milestone",
        performanceFee: next.amount, platformFeeRate: fees.platformFeeRate, platformFeeAmount: fees.platformFeeAmount,
        processorFeeEstimate: fees.processorFeeEstimate, totalChargeAmount: fees.totalChargeAmount,
        artistPayoutAmount: fees.artistPayoutAmount, currency: booking.currency, status: "paid", paidAt: now,
      },
    });
    await tx.booking.update({ where: { id: booking.id }, data: { paymentStatus: "paid", payoutStatus: "scheduled" } });
  });
  await writeAuditLog({ event: "milestone_funded", category: "payment", level: "info", actorUserId: userId, targetType: "BookingMilestone", targetId: milestoneId, metadata: { amount: fees.totalChargeAmount } });
  if (booking.musician.user.email) {
    sendMilestoneEmail({ email: booking.musician.user.email, name: booking.musician.stageName }, {
      heading: "Milestone funded", recipientRole: "creator",
      message: `"${next.label}" for ${booking.title} is funded. The money is held safely, so you can start work.`,
    }).catch((err) => log.error({ err }, "Milestone funded email failed"));
  }
}

export async function submitMilestone(booking: MilestoneBooking, milestoneId: string, now = new Date()) {
  if (booking.status !== "accepted") throw new MilestoneError("This booking isn't active.");
  await assertNoOpenDispute(booking.id);
  const milestone = booking.milestones.find((m) => m.id === milestoneId);
  if (!milestone) throw new MilestoneError("Milestone not found.", 404);
  if (milestone.status === "pending") throw new MilestoneError("The client hasn't funded this milestone yet.", 409);
  const ctx = await loadLateContext(booking, milestone);
  if (ctx.stageAt(now) === 3) throw new MilestoneError("This milestone's final date has passed. The booking is being closed.", 409);
  const claimed = await prisma.bookingMilestone.updateMany({ where: { id: milestoneId, status: "funded" }, data: { status: "submitted", submittedAt: now } });
  if (!claimed.count) throw new MilestoneError("This milestone has already been submitted.", 409);
  if (booking.venue.user.email) {
    sendMilestoneEmail({ email: booking.venue.user.email, name: booking.venue.venueName }, {
      heading: "Milestone ready for review", recipientRole: "client",
      message: `${booking.musician.stageName} submitted "${milestone.label}" for ${booking.title}. Approve it to release the payment to them.`,
    }).catch((err) => log.error({ err }, "Milestone submit email failed"));
  }
}

/**
 * The client approves submitted work. The money is already held, so nothing is
 * charged: any late fee goes back to the client, and what the creative earned is
 * scheduled for payout after the trust-based hold. The next milestone then
 * needs funding; approving the last one completes the booking.
 */
export async function approveMilestone(booking: MilestoneBooking, milestoneId: string, actorUserId: string, now = new Date()) {
  await assertNoOpenDispute(booking.id);
  const milestone = booking.milestones.find((m) => m.id === milestoneId);
  if (!milestone) throw new MilestoneError("Milestone not found.", 404);
  if (milestone.status !== "submitted" || !milestone.submittedAt) throw new MilestoneError("This milestone isn't waiting for approval.", 409);
  const transaction = await prisma.marketplaceTransaction.findFirst({ where: { providerPaymentId: milestone.stripePaymentIntentId ?? "none", bookingId: booking.id } });
  if (!transaction) throw new MilestoneError("The payment for this milestone wasn't found.", 409);

  const ctx = await loadLateContext(booking, milestone);
  const fee = lateFeeForMilestone(ctx, milestone.submittedAt);
  const claimed = await prisma.bookingMilestone.updateMany({ where: { id: milestoneId, status: "submitted" }, data: { status: "approved", approvedAt: now } });
  if (!claimed.count) throw new MilestoneError("This milestone isn't waiting for approval.", 409);

  try {
    let refunded = transaction.refundedAmount;
    if (fee.percent > 0) {
      const amount = round2(Math.max(0, refundForRatio(transaction, fee.percent) - transaction.refundedAmount));
      if (amount > 0) {
        await refundCharge(transaction.providerPaymentId!, amount, `latefee-milestone-${milestoneId}`);
        refunded = round2(transaction.refundedAmount + amount);
        await prisma.$transaction([
          prisma.marketplaceTransaction.update({ where: { id: transaction.id }, data: { refundedAmount: refunded, refundedAt: now, status: refunded >= refundableBase(transaction) - 0.005 ? "refunded" : "partially_refunded" } }),
          prisma.booking.update({ where: { id: booking.id }, data: { refundedAmount: { increment: amount } } }),
        ]);
      }
    }
    const plan = await planBookingPayout({ venueId: booking.venueId, musicianId: booking.musicianId, fee: milestone.amount }, now);
    const isLast = booking.milestones.every((m) => m.id === milestoneId || m.status === "approved" || m.status === "paid");
    const next = booking.milestones.find((m) => m.status === "pending");
    await prisma.$transaction(async (tx) => {
      await tx.bookingMilestone.update({ where: { id: milestoneId }, data: { payoutReleaseAt: plan.releaseAt, payoutHoldDays: plan.holdDays, payoutStatus: "pending", lateDays: fee.lateDays, lateFeePercent: fee.percent } });
      if (next) await tx.bookingMilestone.update({ where: { id: next.id }, data: { fundingDueAt: new Date(now.getTime() + NEXT_FUNDING_WINDOW_MS) } });
      if (isLast) await tx.booking.update({ where: { id: booking.id }, data: { status: "completed", paymentStatus: "paid" } });
    });
    await writeAuditLog({ event: "milestone_approved", category: "payment", level: "info", actorUserId, targetType: "BookingMilestone", targetId: milestoneId, metadata: { lateDays: fee.lateDays, lateFeePercent: fee.percent, payoutReleaseAt: plan.releaseAt.toISOString() } });

    if (booking.musician.user.email) {
      sendMilestoneEmail({ email: booking.musician.user.email, name: booking.musician.stageName }, {
        heading: "Milestone approved", recipientRole: "creator",
        message: `"${milestone.label}" for ${booking.title} was approved${fee.percent > 0 ? `, with a late fee of ${Math.round(fee.percent * 100)}% returned to the client` : ""}. Your payout is expected on ${plan.releaseAt.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}.`,
      }).catch((err) => log.error({ err }, "Milestone approved email failed"));
    }
    if (next && booking.venue.user.email) {
      sendMilestoneEmail({ email: booking.venue.user.email, name: booking.venue.venueName }, {
        heading: "Fund the next milestone", recipientRole: "client",
        message: `Fund "${next.label}" for ${booking.title} so ${booking.musician.stageName} can start it. It needs to be paid before work begins.`,
      }).catch((err) => log.error({ err }, "Next milestone email failed"));
    }
    return { lateFee: fee, payoutReleaseAt: plan.releaseAt, next: next?.id ?? null };
  } catch (error) {
    await prisma.bookingMilestone.updateMany({ where: { id: milestoneId, status: "approved", payoutReleaseAt: null }, data: { status: "submitted", approvedAt: null } });
    log.error({ err: error, milestoneId }, "Approving a milestone failed");
    throw new MilestoneError("The milestone couldn't be approved. Nothing has been paid out; please try again.", 502);
  }
}

/**
 * When a milestone booking is cancelled, funded work that was not approved is
 * treated as earned by the creative for whatever share was not refunded, and is
 * paid out after the usual hold.
 */
export async function settleFundedMilestones(bookingId: string, now = new Date()) {
  const booking = await prisma.booking.findUnique({ where: { id: bookingId }, select: { venueId: true, musicianId: true, milestones: true, transactions: true } });
  if (!booking) return;
  for (const milestone of booking.milestones.filter((m) => m.status === "funded")) {
    const charge = booking.transactions.find((t) => t.providerPaymentId === milestone.stripePaymentIntentId);
    const earned = charge ? payoutForCharge(charge) : 0;
    const plan = earned > 0 ? await planBookingPayout({ venueId: booking.venueId, musicianId: booking.musicianId, fee: milestone.amount }, now) : null;
    await prisma.bookingMilestone.update({
      where: { id: milestone.id },
      data: { status: "approved", approvedAt: now, payoutStatus: earned > 0 ? "pending" : "cancelled", payoutReleaseAt: plan?.releaseAt ?? null, payoutHoldDays: plan?.holdDays ?? null },
    });
  }
}

/** Pays creators for milestones whose hold has passed, skipping disputed or frozen bookings. Returns how many were paid. */
export async function releaseDueMilestonePayouts(now = new Date()) {
  const due = await prisma.bookingMilestone.findMany({
    where: { status: "approved", payoutStatus: "pending", payoutReleaseAt: { lte: now }, booking: { payoutsFrozenAt: null, chargebackAt: null } },
    include: { booking: { include: { musician: { include: { user: { select: { email: true } } } }, venue: { select: { venueName: true } } } } },
  });
  let released = 0;
  for (const milestone of due) {
    const booking = milestone.booking;
    try {
      if (await prisma.bookingDispute.count({ where: { bookingId: booking.id, status: { in: OPEN_DISPUTE_STATUSES } } })) continue;
      const musician = booking.musician;
      if (!musician.stripeConnectAccountId || !musician.stripePayoutsEnabled) continue;
      const transaction = await prisma.marketplaceTransaction.findFirst({ where: { providerPaymentId: milestone.stripePaymentIntentId ?? "none", bookingId: booking.id } });
      if (!transaction) continue;
      const amount = payoutForCharge(transaction);
      if (amount <= 0) {
        await prisma.bookingMilestone.update({ where: { id: milestone.id }, data: { payoutStatus: "cancelled" } });
        continue;
      }
      const intent = await stripe.paymentIntents.retrieve(transaction.providerPaymentId!);
      const chargeId = typeof intent.latest_charge === "string" ? intent.latest_charge : intent.latest_charge?.id;
      if (!chargeId) continue;
      const transfer: Stripe.Transfer = await stripe.transfers.create({
        amount: toMinorUnits(amount), currency: booking.currency.toLowerCase(), destination: musician.stripeConnectAccountId, source_transaction: chargeId,
        description: `Milestone "${milestone.label}" for booking ${booking.id}`, metadata: { bookingId: booking.id, milestoneId: milestone.id },
      }, { idempotencyKey: `milestone-payout-${milestone.id}-${toMinorUnits(amount)}` });
      await prisma.$transaction([
        prisma.payout.create({ data: { transactionId: transaction.id, musicianId: musician.id, providerPayoutId: transfer.id, amount, currency: booking.currency, status: "paid", paidAt: now } }),
        prisma.bookingMilestone.update({ where: { id: milestone.id }, data: { status: "paid", paidAt: now, payoutStatus: "paid" } }),
      ]);
      released++;
      await writeAuditLog({ event: "milestone_payout_released", category: "payment", level: "info", targetType: "BookingMilestone", targetId: milestone.id, metadata: { transferId: transfer.id, amount } });
      if (musician.user.email) {
        sendMilestoneEmail({ email: musician.user.email, name: musician.stageName }, {
          heading: "Milestone paid", recipientRole: "creator", message: `"${milestone.label}" for ${booking.title}: ${amount.toFixed(2)} ${booking.currency} is on its way to you.`,
        }).catch((err) => log.error({ err }, "Milestone paid email failed"));
      }
    } catch (error) {
      log.error({ err: error, milestoneId: milestone.id }, "Couldn't pay out a milestone");
    }
  }
  return released;
}
