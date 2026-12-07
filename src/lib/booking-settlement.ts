import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { stripe, toMinorUnits } from "@/lib/stripe";
import { releaseHold, refundCharge } from "@/lib/booking-escrow";
import { combineEventDateAndStartTime } from "@/lib/event-datetime";
import { clientRefundRatio, isTimedProject, payoutForCharge, projectRefund, refundableBase, refundForRatio } from "@/lib/cancellation-policy";
import { planBookingPayout } from "@/lib/trust-data";
import { settleFundedMilestones } from "@/lib/milestones";
import { writeAuditLog } from "@/lib/audit-log";
import { sendBookingCancelledEmail } from "@/lib/email-templates";
import { getLogger } from "@/lib/logger";

const log = getLogger("booking-settlement");
const round2 = (value: number) => Math.round(value * 100) / 100;

export class SettlementError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

const bookingInclude = {
  transactions: { where: { providerPaymentId: { not: null }, status: { in: ["paid", "partially_refunded"] } }, orderBy: { createdAt: "asc" } },
  milestones: true,
  disputes: { select: { status: true } },
  musician: { select: { id: true, userId: true, stageName: true, user: { select: { email: true } } } },
  venue: { select: { id: true, userId: true, venueName: true, user: { select: { email: true } } } },
} satisfies Prisma.BookingInclude;

type SettlementBooking = Prisma.BookingGetPayload<{ include: typeof bookingInclude }>;
type Charge = SettlementBooking["transactions"][number];

const OPEN_DISPUTE = ["pending_response", "accepted", "declined", "auto_resolved", "escalated"];

export interface CancellationPreview {
  /** Share of what the client paid that comes back. */
  ratio: number;
  /** Money that goes back to the client. */
  refundAmount: number;
  /** What the creator still earns (before the payout hold). */
  creatorEarns: number;
  /** True when the booking has no money in it yet (only a hold, or nothing). */
  unpaid: boolean;
  reason: "creator_cancelled" | "more_than_14_days" | "between_7_and_14_days" | "under_7_days" | "milestone_work_kept" | "unpaid" | "project_free_window" | "project_share_kept";
  /** For project bookings: the share of the payment the creator keeps. */
  keptShare?: number;
}

/** Works out what a cancellation would do, without doing anything. */
/**
 * Share of one charge that goes back to the client when the booking is cancelled.
 * A milestone's money is only at stake while it is funded and not yet approved:
 * approved milestones were earned, and a funded one is refunded by the same
 * time-based rule as a project (in full if the creator cancels).
 */
function ratioForCharge(booking: SettlementBooking, charge: Charge, by: "musician" | "venue", base: number, now: Date) {
  if (booking.paymentStructure !== "milestone") return base;
  const milestone = booking.milestones.find((m) => m.stripePaymentIntentId === charge.providerPaymentId);
  if (!milestone || milestone.status !== "funded") return 0;
  if (by === "musician") return 1;
  return projectRefund({ acceptedAt: milestone.fundedAt ?? booking.createdAt, dueAt: milestone.dueDate ?? booking.dueDate ?? booking.eventDate }, now).ratio;
}

/** Works out what a cancellation would do, without doing anything. */
export function previewCancellationFor(booking: SettlementBooking, by: "musician" | "venue", now = new Date()): CancellationPreview {
  const charges = booking.transactions;
  if (charges.length === 0) return { ratio: 0, refundAmount: 0, creatorEarns: 0, unpaid: true, reason: "unpaid" };
  const milestone = booking.paymentStructure === "milestone";
  const eventStart = combineEventDateAndStartTime(booking.eventDate, booking.startTime);
  const project = !milestone && by === "venue" && isTimedProject(booking) ? projectRefund({ acceptedAt: booking.createdAt, dueAt: booking.dueDate ?? booking.eventDate, startedAt: booking.workStartedAt }, now) : null;
  const base = by === "musician" ? 1 : project ? project.ratio : clientRefundRatio(eventStart, now);
  let refundAmount = 0, creatorEarns = 0, ratio = base, held = false;
  for (const charge of charges) {
    const r = ratioForCharge(booking, charge, by, base, now);
    if (milestone && charge.refundedAmount < refundableBase(charge) && booking.milestones.some((m) => m.stripePaymentIntentId === charge.providerPaymentId && m.status === "funded")) { held = true; ratio = r; }
    const remaining = Math.max(0, refundableBase(charge) - charge.refundedAmount);
    const refund = Math.min(remaining, Math.max(0, refundForRatio(charge, r) - charge.refundedAmount));
    refundAmount += refund;
    creatorEarns += payoutForCharge({ ...charge, refundedAmount: charge.refundedAmount + refund });
  }
  if (milestone && !held) ratio = 0;
  const reason = milestone
    ? (by === "musician" && held ? "creator_cancelled" : held ? (ratio === 1 ? "project_free_window" : "project_share_kept") : "milestone_work_kept")
    : by === "musician" ? "creator_cancelled" : project ? project.reason : ratio === 1 ? "more_than_14_days" : ratio === 0.5 ? "between_7_and_14_days" : "under_7_days";
  return { ratio, refundAmount: round2(refundAmount), creatorEarns: round2(creatorEarns), unpaid: false, reason, ...(project ? { keptShare: project.kept } : milestone && held && by === "venue" ? { keptShare: round2(1 - ratio) } : {}) };
}

export async function loadBookingForSettlement(id: string) {
  return prisma.booking.findUnique({ where: { id }, include: bookingInclude });
}

/**
 * Cancels a booking and settles the money by the cancellation policy: the
 * creator cancelling refunds the client in full; the client cancelling refunds
 * 100% / 50% / 0% by how far off the event is. Processing fees are never
 * refunded; the platform fee is returned with each refund. Whatever is not
 * refunded stays earned by the creator and is paid out after the usual hold.
 */
export async function cancelBooking(params: { bookingId: string; by: "musician" | "venue"; actorUserId: string; now?: Date; /** Settling a booking whose creator missed the final date, after the deadline has passed. */ afterDeadline?: boolean }) {
  const now = params.now ?? new Date();
  const booking = await loadBookingForSettlement(params.bookingId);
  if (!booking) throw new SettlementError("Booking not found", 404);
  if (booking.status !== "pending" && booking.status !== "accepted") throw new SettlementError("This booking can no longer be cancelled.");
  if (booking.cancellationSettledAt) throw new SettlementError("This booking has already been cancelled.", 409);
  if (booking.disputes.some((d) => OPEN_DISPUTE.includes(d.status))) throw new SettlementError("This booking has an open dispute. It has to be resolved first.", 409);
  if (booking.paymentStructure === "milestone" && booking.milestones.some((m) => m.status === "submitted")) {
    throw new SettlementError("There is submitted work waiting for review. Approve it or report a problem before cancelling.", 409);
  }

  if (isTimedProject(booking) && booking.deliveredAt && params.by === "venue") {
    throw new SettlementError("The creative has delivered this work. Approve it, or use \"Report a problem\" if something is wrong.", 409);
  }

  const preview = previewCancellationFor(booking, params.by, now);

  if (preview.unpaid) {
    if (booking.stripePaymentIntentId && booking.paymentStatus !== "paid") await releaseHold(booking.stripePaymentIntentId);
    await prisma.booking.update({
      where: { id: booking.id },
      data: { status: "cancelled", negotiationStatus: "none", paymentStatus: "cancelled", payoutStatus: "cancelled", cancelledAt: now, cancelledByUserId: params.actorUserId, cancellationSettledAt: now },
    });
  } else {
    const eventStart = combineEventDateAndStartTime(booking.eventDate, booking.startTime);
    if (now >= eventStart && booking.paymentStructure !== "milestone" && !params.afterDeadline) throw new SettlementError("This booking has already started. Use \"Report a problem\" instead.");

    // 1. Refunds. Idempotency keys make a retry after a failure safe.
    const refunded = new Map<string, number>();
    for (const charge of booking.transactions) {
      const remaining = Math.max(0, refundableBase(charge) - charge.refundedAmount);
      const amount = round2(Math.min(remaining, Math.max(0, refundForRatio(charge, ratioForCharge(booking, charge, params.by, preview.ratio, now)) - charge.refundedAmount)));
      if (amount <= 0) continue;
      await refundCharge(charge.providerPaymentId!, amount, `cancel-${booking.id}-${charge.providerPaymentId}-${toMinorUnits(amount)}`);
      refunded.set(charge.id, amount);
    }

    // 2. Records.
    const updatedCharges: Charge[] = booking.transactions.map((c) => ({ ...c, refundedAmount: round2(c.refundedAmount + (refunded.get(c.id) ?? 0)) }));
    const fullyRefunded = updatedCharges.every((c) => c.refundedAmount >= refundableBase(c) - 0.005);
    const anyRefund = updatedCharges.some((c) => c.refundedAmount > 0);
    const owed = round2(updatedCharges.reduce((sum, c) => sum + payoutForCharge(c), 0));
    const plan = owed > 0 && booking.paymentStructure !== "milestone" ? await planBookingPayout(booking, now) : null;
    const reserve = plan && plan.reserveShare > 0 ? round2(owed * plan.reserveShare) : 0;

    await prisma.$transaction(async (tx) => {
      for (const charge of updatedCharges) {
        const refundedNow = refunded.get(charge.id) ?? 0;
        if (refundedNow <= 0) continue;
        await tx.marketplaceTransaction.update({
          where: { id: charge.id },
          data: { refundedAmount: charge.refundedAmount, refundedAt: now, status: charge.refundedAmount >= refundableBase(charge) - 0.005 ? "refunded" : "partially_refunded" },
        });
      }
      await tx.booking.update({
        where: { id: booking.id },
        data: {
          status: "cancelled", negotiationStatus: "none", cancelledAt: now, cancelledByUserId: params.actorUserId, cancellationSettledAt: now,
          refundRatio: preview.ratio, refundedAmount: round2(booking.refundedAmount + [...refunded.values()].reduce((a, b) => a + b, 0)),
          paymentStatus: fullyRefunded ? "refunded" : anyRefund ? "partially_refunded" : "paid",
          payoutStatus: owed > 0 && booking.paymentStructure !== "milestone" ? "pending" : "cancelled",
          ...(plan ? { payoutReleaseAt: plan.releaseAt, payoutHoldDays: plan.holdDays, payoutReserveAmount: reserve, payoutReserveReleaseAt: plan.reserveReleaseAt } : {}),
        },
      });
    });
    // Funded milestones that were not refunded are earned: schedule their payouts.
    if (booking.paymentStructure === "milestone") await settleFundedMilestones(booking.id, now);
  }

  await writeAuditLog({
    event: "booking_cancelled",
    category: "booking",
    level: "info",
    actorUserId: params.actorUserId,
    targetType: "Booking",
    targetId: booking.id,
    metadata: { by: params.by, reason: preview.reason, ratio: preview.ratio, refundAmount: preview.refundAmount, creatorEarns: preview.creatorEarns },
  });

  const eventDate = booking.eventDate;
  const currency = booking.currency;
  const payoutAt = (await prisma.booking.findUnique({ where: { id: booking.id }, select: { payoutReleaseAt: true } }))?.payoutReleaseAt ?? null;
  if (booking.venue.user.email) {
    sendBookingCancelledEmail({ email: booking.venue.user.email, name: booking.venue.venueName }, { otherPartyName: booking.musician.stageName, eventDate, currency, recipientRole: "client", ...(preview.unpaid ? {} : { refundAmount: preview.refundAmount }) })
      .catch((err) => log.error({ err }, "Failed to send booking cancelled email"));
  }
  if (booking.musician.user.email) {
    sendBookingCancelledEmail({ email: booking.musician.user.email, name: booking.musician.stageName }, { otherPartyName: booking.venue.venueName, eventDate, currency, recipientRole: "creator", ...(preview.unpaid ? {} : { creatorEarns: preview.creatorEarns, creatorPayoutAt: payoutAt }) })
      .catch((err) => log.error({ err }, "Failed to send booking cancelled email"));
  }
  return preview;
}

/**
 * Closes a booking after an administrator rules on a cancellation dispute. The
 * booking is cancelled, whatever the client was refunded is already on record,
 * and the creator is paid what they still earn after the usual hold.
 */
export async function finishDisputedCancellation(bookingId: string, actorUserId: string, now = new Date()) {
  const booking = await loadBookingForSettlement(bookingId);
  if (!booking || booking.cancellationSettledAt || (booking.status !== "accepted" && booking.status !== "pending")) return null;
  const owed = round2(booking.transactions.reduce((sum, c) => sum + payoutForCharge(c), 0));
  const plan = owed > 0 && booking.paymentStructure !== "milestone" ? await planBookingPayout(booking, now) : null;
  const reserve = plan && plan.reserveShare > 0 ? round2(owed * plan.reserveShare) : 0;
  if (booking.paymentStructure === "milestone") await settleFundedMilestones(bookingId, now);
  const everyRefunded = booking.transactions.length > 0 && booking.transactions.every((c) => c.refundedAmount >= refundableBase(c) - 0.005);
  return prisma.booking.update({
    where: { id: bookingId },
    data: {
      status: "cancelled", negotiationStatus: "none", cancelledAt: now, cancelledByUserId: actorUserId, cancellationSettledAt: now,
      payoutStatus: owed > 0 && booking.paymentStructure !== "milestone" && !everyRefunded ? "pending" : "cancelled",
      ...(plan ? { payoutReleaseAt: plan.releaseAt, payoutHoldDays: plan.holdDays, payoutReserveAmount: reserve, payoutReserveReleaseAt: plan.reserveReleaseAt } : {}),
    },
  });
}

/**
 * After a refund, pulls back any part of an already-sent payout that the
 * creator is no longer owed. A failed reversal (the creator may have moved the
 * money out already) is logged for follow-up and never blocks the refund.
 */
export async function reverseExcessTransfers(bookingId: string, options: { reason: string; allCharges?: boolean } = { reason: "refund" }) {
  const charges = await prisma.marketplaceTransaction.findMany({
    where: { bookingId, providerPaymentId: { not: null } },
    include: { payouts: { where: { providerPayoutId: { not: null } } } },
  });
  const results: { transferId: string; amount: number; ok: boolean; error?: string }[] = [];
  for (const charge of charges) {
    const sent = round2(charge.payouts.reduce((sum, p) => sum + p.amount - p.reversedAmount, 0));
    const allowed = options.allCharges ? 0 : payoutForCharge(charge);
    let excess = round2(sent - allowed);
    for (const payout of [...charge.payouts].reverse()) {
      if (excess <= 0.004) break;
      const reversible = round2(payout.amount - payout.reversedAmount);
      const amount = Math.min(excess, reversible);
      if (amount <= 0) continue;
      try {
        await stripe.transfers.createReversal(payout.providerPayoutId!, { amount: toMinorUnits(amount), metadata: { bookingId, reason: options.reason } }, { idempotencyKey: `reverse-${payout.id}-${toMinorUnits(payout.reversedAmount + amount)}` });
        await prisma.payout.update({ where: { id: payout.id }, data: { reversedAmount: round2(payout.reversedAmount + amount), reversedAt: new Date() } });
        results.push({ transferId: payout.providerPayoutId!, amount, ok: true });
        excess = round2(excess - amount);
      } catch (error) {
        log.error({ err: error, bookingId, transferId: payout.providerPayoutId }, "Couldn't reverse a transfer; needs manual follow-up");
        await writeAuditLog({ event: "transfer_reversal_failed", category: "payment", level: "critical", targetType: "Booking", targetId: bookingId, metadata: { transferId: payout.providerPayoutId, amount, reason: options.reason } });
        results.push({ transferId: payout.providerPayoutId!, amount, ok: false, error: (error as Error).message });
      }
    }
  }
  return results;
}
