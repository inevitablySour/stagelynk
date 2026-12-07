import type { DisputeStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { writeAuditLog } from "@/lib/audit-log";
import { sendDisputeFiledEmail } from "@/lib/email-templates";
import { getLogger } from "@/lib/logger";

const log = getLogger("booking-disputes");

export const DISPUTE_RESPONSE_WINDOW_MS = 72 * 60 * 60 * 1000;
export const OPEN_DISPUTE_STATUSES: DisputeStatus[] = ["pending_response", "accepted", "declined", "auto_resolved", "escalated"];

export class DisputeError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

/**
 * Opens a dispute on a paid booking. While a dispute is open the booking can't
 * be cancelled or refunded and its payout is held, so the money stays put until
 * an administrator decides. Used by the dispute form and by a creative who
 * cancels because of a problem with the client.
 */
export async function fileBookingDispute(params: {
  bookingId: string;
  initiatedBy: "musician" | "venue";
  userId: string;
  userEmail?: string | null;
  kind: "cancellation" | "refund_request";
  timing: "pre_event" | "post_event";
  reason: string;
  requestedRefundAmount?: number;
  request?: { ipAddress?: string; userAgent?: string; requestId?: string };
}) {
  const booking = await prisma.booking.findUnique({
    where: { id: params.bookingId },
    include: {
      musician: { select: { stageName: true, user: { select: { email: true } } } },
      venue: { select: { venueName: true, user: { select: { email: true } } } },
    },
  });
  if (!booking) throw new DisputeError("Booking not found", 404);
  if (booking.status !== "accepted" && booking.status !== "completed") throw new DisputeError("Only accepted or completed bookings can be disputed.");
  const hasPayment = booking.paymentStatus === "paid"
    || (booking.paymentStructure === "milestone" && await prisma.marketplaceTransaction.count({ where: { bookingId: booking.id, status: "paid" } }) > 0);
  if (!hasPayment) throw new DisputeError("This booking has no payment to dispute.");
  if (await prisma.bookingDispute.findFirst({ where: { bookingId: booking.id, status: { in: OPEN_DISPUTE_STATUSES } } })) {
    throw new DisputeError("There is already an open dispute on this booking.", 409);
  }

  const responseDeadline = new Date(Date.now() + DISPUTE_RESPONSE_WINDOW_MS);
  const dispute = await prisma.bookingDispute.create({
    data: {
      bookingId: booking.id,
      kind: params.kind,
      timing: params.timing,
      initiatedBy: params.initiatedBy,
      initiatorUserId: params.userId,
      reason: params.reason,
      requestedRefundAmount: params.requestedRefundAmount,
      responseDeadline,
    },
  });

  await writeAuditLog({
    event: "dispute_filed",
    category: "booking",
    level: "warn",
    actorUserId: params.userId,
    actorEmail: params.userEmail ?? undefined,
    ipAddress: params.request?.ipAddress,
    userAgent: params.request?.userAgent,
    requestId: params.request?.requestId,
    targetType: "BookingDispute",
    targetId: dispute.id,
    metadata: { bookingId: booking.id, kind: params.kind, timing: params.timing },
  });

  const byCreative = params.initiatedBy === "musician";
  const notifyEmail = byCreative ? booking.venue.user.email : booking.musician.user.email;
  const notifyName = byCreative ? booking.venue.venueName : booking.musician.stageName;
  const otherPartyName = byCreative ? booking.musician.stageName : booking.venue.venueName;
  if (notifyEmail) {
    sendDisputeFiledEmail(
      { email: notifyEmail, name: notifyName },
      { otherPartyName, bookingTitle: booking.title, reason: params.reason, responseDeadline, recipientRole: byCreative ? "client" : "creator" }
    ).catch((err) => log.error({ err }, "Failed to send dispute filed email"));
  }
  return dispute;
}
