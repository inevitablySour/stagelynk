import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { isTimedProject, refundForRatio, refundableBase } from "@/lib/cancellation-policy";
import { refundCharge } from "@/lib/booking-escrow";
import { loadLateContext, lateFeeForProject } from "@/lib/lateness";
import { planBookingPayout } from "@/lib/trust-data";
import { chargeBookingBalance } from "@/lib/balance-charges";
import { writeAuditLog } from "@/lib/audit-log";
import { sendWorkDeliveredEmail, sendDeliveryApprovedEmail } from "@/lib/email-templates";
import { DELIVERY_REVIEW_WINDOW_MS } from "@/lib/project-status";
import { OPEN_DISPUTE_STATUSES } from "@/lib/booking-disputes";
import { getLogger } from "@/lib/logger";

const log = getLogger("project-delivery");

export { DELIVERY_REVIEW_WINDOW_MS };

export class DeliveryError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

const include = {
  musician: { select: { stageName: true, user: { select: { email: true } } } },
  venue: { select: { venueName: true, user: { select: { email: true } } } },
} satisfies Prisma.BookingInclude;

async function load(bookingId: string) {
  const booking = await prisma.booking.findUnique({ where: { id: bookingId }, include });
  if (!booking) throw new DeliveryError("Booking not found", 404);
  if (!isTimedProject(booking)) throw new DeliveryError("Only single-payment projects have a start and delivery step. Milestone projects are delivered milestone by milestone.");
  return booking;
}

function assertWorkable(booking: Awaited<ReturnType<typeof load>>) {
  if (booking.status !== "accepted" || booking.paymentStatus !== "paid") throw new DeliveryError("This project isn't active.");
  if (booking.deliveredAt) throw new DeliveryError("The work has already been delivered.", 409);
}

async function hasOpenDispute(bookingId: string) {
  return (await prisma.bookingDispute.count({ where: { bookingId, status: { in: OPEN_DISPUTE_STATUSES } } })) > 0;
}

/** The creative says they have begun. From now on the client can no longer cancel for a full refund. */
export async function startWork(bookingId: string, actorUserId: string, now = new Date()) {
  const booking = await load(bookingId);
  assertWorkable(booking);
  if (booking.workStartedAt) throw new DeliveryError("You've already marked this project as started.", 409);
  if (await hasOpenDispute(bookingId)) throw new DeliveryError("This booking has an open dispute.", 409);
  const updated = await prisma.booking.update({ where: { id: bookingId }, data: { workStartedAt: now } });
  await writeAuditLog({ event: "project_work_started", category: "booking", level: "info", actorUserId, targetType: "Booking", targetId: bookingId });
  return updated;
}

/** The creative hands in the work with a note on where to find it. The client can no longer cancel; they approve it or report a problem. */
export async function deliverWork(bookingId: string, actorUserId: string, note: string, now = new Date()) {
  const booking = await load(bookingId);
  assertWorkable(booking);
  if (await hasOpenDispute(bookingId)) throw new DeliveryError("This booking has an open dispute.", 409);
  if ((await loadLateContext(booking)).stageAt(now) === 3) throw new DeliveryError("The final date for this project has passed. The booking is being closed and the client refunded.", 409);
  const updated = await prisma.booking.update({
    where: { id: bookingId },
    data: { deliveredAt: now, deliveryNote: note, workStartedAt: booking.workStartedAt ?? now },
  });
  await writeAuditLog({ event: "project_work_delivered", category: "booking", level: "info", actorUserId, targetType: "Booking", targetId: bookingId });
  if (booking.venue.user.email) {
    sendWorkDeliveredEmail({ email: booking.venue.user.email, name: booking.venue.venueName }, { artistName: booking.musician.stageName, projectTitle: booking.title, note, approveBy: new Date(now.getTime() + DELIVERY_REVIEW_WINDOW_MS) })
      .catch((err) => log.error({ err }, "Failed to send work delivered email"));
  }
  return updated;
}

/**
 * Approves delivered work, which completes the booking and schedules the
 * creative's payout. A deposit project's remaining balance is collected first.
 */
export async function approveDelivery(bookingId: string, by: "client" | "auto", actorUserId?: string, now = new Date()) {
  const booking = await load(bookingId);
  if (booking.status !== "accepted" || !booking.deliveredAt) throw new DeliveryError("There is no delivered work waiting for approval.", 409);
  if (booking.deliveryApprovedAt) throw new DeliveryError("This delivery has already been approved.", 409);
  if (await hasOpenDispute(bookingId)) throw new DeliveryError("This booking has an open dispute. It has to be resolved first.", 409);

  if (booking.paymentStructure === "deposit_balance" && !booking.balanceChargedAt) {
    await prisma.booking.update({ where: { id: bookingId }, data: { balanceDueAt: now } });
    const charged = await chargeBookingBalance(bookingId, now);
    if (!charged.charged) throw new DeliveryError("The remaining balance couldn't be collected yet. Please check the saved card and try again.", 402);
  }

  // A late fee goes back to the client, measured to when the work was delivered rather than when it was approved.
  const fee = lateFeeForProject(await loadLateContext(booking), booking.deliveredAt);
  if (fee.percent > 0) {
    const charges = await prisma.marketplaceTransaction.findMany({ where: { bookingId, providerPaymentId: { not: null }, status: { in: ["paid", "partially_refunded"] } }, orderBy: { createdAt: "asc" } });
    let total = 0;
    for (const charge of charges) {
      const amount = Math.round(Math.max(0, refundForRatio(charge, fee.percent) - charge.refundedAmount) * 100) / 100;
      if (amount <= 0) continue;
      await refundCharge(charge.providerPaymentId!, amount, `latefee-${bookingId}-${charge.id}`);
      const refunded = Math.round((charge.refundedAmount + amount) * 100) / 100;
      await prisma.marketplaceTransaction.update({ where: { id: charge.id }, data: { refundedAmount: refunded, refundedAt: now, status: refunded >= refundableBase(charge) - 0.005 ? "refunded" : "partially_refunded" } });
      total += amount;
    }
    if (total > 0) await prisma.booking.update({ where: { id: bookingId }, data: { refundedAmount: { increment: Math.round(total * 100) / 100 } } });
  }

  const plan = await planBookingPayout(booking, now);
  const updated = await prisma.booking.update({
    where: { id: bookingId },
    data: {
      status: "completed",
      deliveryApprovedAt: now,
      lateDays: fee.lateDays,
      lateFeePercent: fee.percent,
      payoutReleaseAt: plan.releaseAt,
      payoutHoldDays: plan.holdDays,
      payoutReserveAmount: plan.reserveShare > 0 ? Math.round(booking.fee * plan.reserveShare * 100) / 100 : 0,
      payoutReserveReleaseAt: plan.reserveReleaseAt,
    },
  });
  await writeAuditLog({ event: by === "auto" ? "project_delivery_auto_approved" : "project_delivery_approved", category: "booking", level: "info", actorUserId, targetType: "Booking", targetId: bookingId });
  if (booking.musician.user.email) {
    sendDeliveryApprovedEmail({ email: booking.musician.user.email, name: booking.musician.stageName }, { projectTitle: booking.title, auto: by === "auto", payoutAt: plan.releaseAt, lateFeePercent: fee.percent })
      .catch((err) => log.error({ err }, "Failed to send delivery approved email"));
  }
  return updated;
}

/** Approves deliveries the client hasn't answered within the review window. Disputed ones are left alone. */
export async function autoApproveDeliveries(now = new Date()) {
  const due = await prisma.booking.findMany({
    where: { source: "project_application", paymentStructure: { not: "milestone" }, status: "accepted", deliveredAt: { lte: new Date(now.getTime() - DELIVERY_REVIEW_WINDOW_MS) }, deliveryApprovedAt: null },
    select: { id: true },
  });
  const approved: string[] = [];
  for (const { id } of due) {
    try {
      await approveDelivery(id, "auto", undefined, now);
      approved.push(id);
    } catch (error) {
      if (!(error instanceof DeliveryError)) log.error({ err: error, bookingId: id }, "Couldn't auto-approve a delivery");
    }
  }
  return approved;
}
