import { prisma } from "@/lib/db";
import { stripe, toMinorUnits } from "@/lib/stripe";
import { writeAuditLog } from "@/lib/audit-log";
import { sendPayoutReleasedEmail } from "@/lib/email-templates";
import { getLogger } from "@/lib/logger";
import { payoutForCharge } from "@/lib/cancellation-policy";
import { RESERVE_SHARE } from "@/lib/trust";
import type { DisputeStatus, Prisma } from "@prisma/client";
import type Stripe from "stripe";

const log = getLogger("payout-release");
const round2 = (value: number) => Math.round(value * 100) / 100;

export class PayoutReleaseError extends Error {}

type BookingWithMusicianAndVenue = Prisma.BookingGetPayload<{
  include: {
    musician: { include: { user: { select: { email: true } } } };
    venue: { select: { venueName: true } };
  };
}>;

const OPEN_DISPUTE_FILTER = { notIn: ["resolved_refund_full", "resolved_refund_partial", "resolved_no_refund"] as DisputeStatus[] };

async function paidCharges(bookingId: string) {
  return prisma.marketplaceTransaction.findMany({
    where: { bookingId, providerPaymentId: { not: null }, status: { in: ["paid", "partially_refunded"] } },
    orderBy: { createdAt: "asc" },
  });
}

async function assertNoOpenDispute(bookingId: string) {
  const openDispute = await prisma.bookingDispute.findFirst({ where: { bookingId, status: OPEN_DISPUTE_FILTER } });
  if (openDispute) throw new PayoutReleaseError("This booking has an open dispute and cannot be paid out yet.");
}

async function chargeIdFor(intentId: string) {
  const paymentIntent = await stripe.paymentIntents.retrieve(intentId);
  const chargeId = typeof paymentIntent.latest_charge === "string" ? paymentIntent.latest_charge : paymentIntent.latest_charge?.id;
  if (!chargeId) throw new PayoutReleaseError("Unable to locate the original charge for this booking.");
  return chargeId;
}

/**
 * Creates the Stripe Transfers that pay the creator for a completed booking, or
 * for the part of a cancelled booking that was not refunded (separate charges
 * and transfers: each transfer draws from its own charge via
 * `source_transaction`). Amounts come from the recorded charges after refunds,
 * so a refunded booking is never paid out in full. A share of large bookings is
 * held back as a reserve and released later by `releaseReserveForBooking`.
 * Shared by the early-release route and the auto-release cron.
 * See .claude/skills/stripe-connect/SKILL.md.
 */
export async function releasePayoutForBooking(
  booking: BookingWithMusicianAndVenue,
  options: { event: "payout_released_early" | "payout_released_auto"; actorUserId?: string }
) {
  const cancelledWithEarnings = booking.status === "cancelled" && Boolean(booking.cancellationSettledAt);
  if (booking.status !== "completed" && !cancelledWithEarnings) {
    throw new PayoutReleaseError("Only completed bookings can be paid out.");
  }
  if (booking.payoutStatus !== "pending") {
    throw new PayoutReleaseError("This booking has already been paid out or is not eligible.");
  }
  if (booking.payoutsFrozenAt) {
    throw new PayoutReleaseError("Payouts for this booking are paused while a payment dispute with the bank is reviewed.");
  }
  if (booking.paymentStructure === "milestone") {
    throw new PayoutReleaseError("Milestone bookings are paid out as each milestone is approved.");
  }
  if (booking.status === "completed" && booking.paymentStructure === "deposit_balance" && (!booking.balanceChargedAt || !booking.balancePaymentIntentId)) {
    throw new PayoutReleaseError("The balance for this booking hasn't been paid yet.");
  }

  const charges = await paidCharges(booking.id);
  if (charges.length === 0) throw new PayoutReleaseError("No payment was recorded for this booking.");

  const musician = booking.musician;
  if (!musician.stripeConnectAccountId || !musician.stripePayoutsEnabled) {
    throw new PayoutReleaseError("The musician hasn't finished setting up their payout account yet.");
  }
  await assertNoOpenDispute(booking.id);

  const reserveShare = booking.payoutReserveAmount > 0 ? RESERVE_SHARE : 0;
  const sends: { chargeId: string; intentId: string; transactionId: string; amount: number }[] = [];
  for (const charge of charges) {
    const net = payoutForCharge(charge);
    const amount = round2(net * (1 - reserveShare));
    if (amount > 0) sends.push({ chargeId: await chargeIdFor(charge.providerPaymentId!), intentId: charge.providerPaymentId!, transactionId: charge.id, amount });
  }

  if (sends.length === 0) {
    await prisma.booking.update({ where: { id: booking.id }, data: { payoutStatus: "cancelled" } });
    return null;
  }

  const transfers: Stripe.Transfer[] = [];
  for (const send of sends) {
    transfers.push(await stripe.transfers.create({
      amount: toMinorUnits(send.amount),
      currency: booking.currency.toLowerCase(),
      destination: musician.stripeConnectAccountId,
      source_transaction: send.chargeId,
      description: `Payout for booking ${booking.id}`,
      metadata: { bookingId: booking.id },
    }, { idempotencyKey: `payout-${booking.id}-${send.intentId}-${toMinorUnits(send.amount)}` }));
  }
  const totalNet = round2(sends.reduce((sum, s) => sum + s.amount, 0));

  await prisma.$transaction(async (tx) => {
    await tx.booking.update({ where: { id: booking.id }, data: { payoutStatus: "paid" } });
    for (const [index, send] of sends.entries()) {
      await tx.payout.create({
        data: { transactionId: send.transactionId, musicianId: musician.id, providerPayoutId: transfers[index].id, amount: send.amount, currency: booking.currency, status: "paid", paidAt: new Date() },
      });
    }
  });

  await writeAuditLog({
    event: options.event,
    category: "payment",
    level: "info",
    actorUserId: options.actorUserId,
    targetType: "Booking",
    targetId: booking.id,
    metadata: { transferIds: transfers.map((t) => t.id), amount: totalNet, reserved: reserveShare > 0 },
  });

  if (musician.user.email) {
    sendPayoutReleasedEmail(
      { email: musician.user.email, name: musician.stageName },
      { venueName: booking.venue.venueName, amount: totalNet, currency: booking.currency }
    ).catch((err) => log.error({ err }, "Failed to send payout released email"));
  }

  return transfers[0];
}

/** Pays out the reserved share of a large booking once its reserve period has passed without a dispute or chargeback. */
export async function releaseReserveForBooking(booking: BookingWithMusicianAndVenue) {
  if (booking.payoutReserveReleasedAt || booking.payoutReserveAmount <= 0) return null;
  if (booking.payoutStatus !== "paid") throw new PayoutReleaseError("The main payout has not gone out yet.");
  if (booking.payoutsFrozenAt || booking.chargebackAt) throw new PayoutReleaseError("Payouts for this booking are paused.");
  const musician = booking.musician;
  if (!musician.stripeConnectAccountId || !musician.stripePayoutsEnabled) throw new PayoutReleaseError("The musician hasn't finished setting up their payout account yet.");
  await assertNoOpenDispute(booking.id);

  const sends: { chargeId: string; intentId: string; transactionId: string; amount: number }[] = [];
  for (const charge of await paidCharges(booking.id)) {
    const amount = round2(payoutForCharge(charge) * RESERVE_SHARE);
    if (amount > 0) sends.push({ chargeId: await chargeIdFor(charge.providerPaymentId!), intentId: charge.providerPaymentId!, transactionId: charge.id, amount });
  }
  const transfers: Stripe.Transfer[] = [];
  for (const send of sends) {
    transfers.push(await stripe.transfers.create({
      amount: toMinorUnits(send.amount),
      currency: booking.currency.toLowerCase(),
      destination: musician.stripeConnectAccountId,
      source_transaction: send.chargeId,
      description: `Reserve payout for booking ${booking.id}`,
      metadata: { bookingId: booking.id, kind: "reserve" },
    }, { idempotencyKey: `payout-reserve-${booking.id}-${send.intentId}-${toMinorUnits(send.amount)}` }));
  }
  await prisma.$transaction(async (tx) => {
    await tx.booking.update({ where: { id: booking.id }, data: { payoutReserveReleasedAt: new Date() } });
    for (const [index, send] of sends.entries()) {
      await tx.payout.create({ data: { transactionId: send.transactionId, musicianId: musician.id, providerPayoutId: transfers[index].id, amount: send.amount, currency: booking.currency, status: "paid", paidAt: new Date() } });
    }
  });
  await writeAuditLog({ event: "payout_reserve_released", category: "payment", level: "info", targetType: "Booking", targetId: booking.id, metadata: { transferIds: transfers.map((t) => t.id) } });
  return transfers;
}
