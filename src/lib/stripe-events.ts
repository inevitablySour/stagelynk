import type Stripe from "stripe";
import { fromMinorUnits } from "@/lib/stripe";
import { prisma } from "@/lib/db";
import { writeAuditLog } from "@/lib/audit-log";
import { reconcileOpenCallRefund } from "@/lib/open-call-payments";
import { refundableBase } from "@/lib/cancellation-policy";
import { reverseExcessTransfers } from "@/lib/booking-settlement";
import { getLogger } from "@/lib/logger";

const log = getLogger("stripe-events");
const round2 = (value: number) => Math.round(value * 100) / 100;

const intentIdOf = (value: string | Stripe.PaymentIntent | null | undefined) => (typeof value === "string" ? value : value?.id);

/** Finds the booking a charge belongs to: any of its recorded charges (deposit, balance, milestone) or its main payment. */
async function bookingForIntent(intentId: string) {
  const viaTransaction = await prisma.marketplaceTransaction.findFirst({ where: { providerPaymentId: intentId }, select: { bookingId: true } });
  const booking = await prisma.booking.findFirst({
    where: viaTransaction
      ? { id: viaTransaction.bookingId }
      : { OR: [{ stripePaymentIntentId: intentId }, { balancePaymentIntentId: intentId }] },
  });
  return booking;
}

/** Keeps our records in step with refunds, including ones made in the Stripe dashboard. Amounts are taken as totals from Stripe, so repeating an event is harmless. */
export async function handleChargeRefunded(charge: Stripe.Charge) {
  const intentId = intentIdOf(charge.payment_intent);
  if (!intentId) return;
  const matched = await bookingForIntent(intentId);
  const bookingId = matched?.id ?? charge.metadata?.bookingId;
  if (!bookingId) return;

  const isFullRefund = charge.amount_refunded >= charge.amount;
  // Open-call bookings keep their reservation handling, except for cancellations we settled ourselves.
  if (matched?.source === "job_application" && !matched.cancellationSettledAt) {
    await reconcileOpenCallRefund(bookingId, intentId, isFullRefund);
    return;
  }

  const refundedTotal = fromMinorUnits(charge.amount_refunded);
  const transaction = await prisma.marketplaceTransaction.findFirst({ where: { bookingId, providerPaymentId: intentId } });
  if (transaction) {
    const fully = refundedTotal >= refundableBase(transaction) - 0.005;
    await prisma.marketplaceTransaction.update({
      where: { id: transaction.id },
      data: { refundedAmount: refundedTotal, refundedAt: new Date(), status: fully ? "refunded" : "partially_refunded" },
    });
  }

  const all = await prisma.marketplaceTransaction.findMany({ where: { bookingId, providerPaymentId: { not: null } } });
  // A payment we never recorded (such as a late bank payment sent straight back) leaves the booking as it is.
  if (all.length === 0) return;
  const everyChargeRefunded = all.length > 0 && all.every((t) => t.refundedAmount >= refundableBase(t) - 0.005);
  const booking = await prisma.booking.update({
    where: { id: bookingId },
    data: {
      refundedAmount: round2(all.reduce((sum, t) => sum + t.refundedAmount, 0)),
      paymentStatus: everyChargeRefunded ? "refunded" : "partially_refunded",
    },
  });
  if (everyChargeRefunded && booking.payoutStatus === "pending") await prisma.booking.update({ where: { id: bookingId }, data: { payoutStatus: "cancelled" } });

  await writeAuditLog({
    event: "payment_refunded",
    category: "payment",
    level: "info",
    targetType: "Booking",
    targetId: bookingId,
    metadata: { chargeId: charge.id, amountRefunded: refundedTotal, fullRefund: isFullRefund },
  });

  // A refund made outside our own flows may leave the creator holding money they are no longer owed.
  if (!matched?.cancellationSettledAt) await reverseExcessTransfers(bookingId, { reason: "refund_event" });
}

/**
 * A chargeback (the client disputing the charge with their bank) freezes any
 * payout that has not gone out yet and counts against the client's trust level.
 * Money already sent to the creator is pulled back only if the dispute is lost.
 */
export async function handleChargebackCreated(dispute: Stripe.Dispute) {
  const intentId = intentIdOf(dispute.payment_intent);
  if (!intentId) return;
  const booking = await bookingForIntent(intentId);
  if (!booking) return;

  await prisma.booking.update({
    where: { id: booking.id },
    data: { chargebackAt: booking.chargebackAt ?? new Date(), payoutsFrozenAt: booking.payoutsFrozenAt ?? new Date() },
  });
  await writeAuditLog({
    event: "chargeback_created",
    category: "payment",
    level: "critical",
    targetType: "Booking",
    targetId: booking.id,
    metadata: { disputeId: dispute.id, amount: fromMinorUnits(dispute.amount), reason: dispute.reason, evidenceDueBy: dispute.evidence_details?.due_by ? new Date(dispute.evidence_details.due_by * 1000).toISOString() : null, payoutAlreadySent: booking.payoutStatus === "paid" },
  });
  log.error({ bookingId: booking.id, disputeId: dispute.id }, "Chargeback received: payouts frozen, evidence needed");
}

/** Won: unfreeze and clear the mark. Lost: the money is gone, so the creator's share is reversed and the booking counts as fully refunded. */
export async function handleChargebackClosed(dispute: Stripe.Dispute) {
  const intentId = intentIdOf(dispute.payment_intent);
  if (!intentId) return;
  const booking = await bookingForIntent(intentId);
  if (!booking) return;

  if (dispute.status === "won" || dispute.status === "warning_closed") {
    await prisma.booking.update({ where: { id: booking.id }, data: { payoutsFrozenAt: null, chargebackAt: null } });
    await writeAuditLog({ event: "chargeback_won", category: "payment", level: "info", targetType: "Booking", targetId: booking.id, metadata: { disputeId: dispute.id } });
    return;
  }
  if (dispute.status !== "lost") return;

  const transaction = await prisma.marketplaceTransaction.findFirst({ where: { bookingId: booking.id, providerPaymentId: intentId } });
  if (transaction) {
    await prisma.marketplaceTransaction.update({ where: { id: transaction.id }, data: { refundedAmount: refundableBase(transaction), status: "refunded", refundedAt: new Date() } });
  }
  const all = await prisma.marketplaceTransaction.findMany({ where: { bookingId: booking.id, providerPaymentId: { not: null } } });
  const everything = all.every((t) => t.refundedAmount >= refundableBase(t) - 0.005);
  await prisma.booking.update({
    where: { id: booking.id },
    data: { paymentStatus: everything ? "refunded" : "partially_refunded", ...(everything && booking.payoutStatus === "pending" ? { payoutStatus: "cancelled" } : {}) },
  });
  const reversals = await reverseExcessTransfers(booking.id, { reason: "chargeback_lost" });
  await writeAuditLog({ event: "chargeback_lost", category: "payment", level: "critical", targetType: "Booking", targetId: booking.id, metadata: { disputeId: dispute.id, amount: fromMinorUnits(dispute.amount), reversals } });
}
