import { prisma } from "@/lib/db";
import { cancelBooking, SettlementError } from "@/lib/booking-settlement";
import { loadLateContext, decideExpiredExtensions } from "@/lib/lateness";
import { issueStrike } from "@/lib/strikes";
import { writeAuditLog } from "@/lib/audit-log";
import { getLogger } from "@/lib/logger";

const log = getLogger("late-settlement");

/**
 * The creative missed the final date: the client is refunded everything that
 * wasn't approved (processing fees aside), the booking is cancelled and the
 * creative gets a strike. For a milestone booking, approved milestones are kept
 * and nothing more is charged.
 */
export async function settleFinalLateness(bookingId: string, milestoneId: string | null, now = new Date()) {
  const booking = await prisma.booking.findUnique({ where: { id: bookingId }, select: { id: true, title: true, status: true, musicianId: true, musician: { select: { userId: true } } } });
  if (!booking || booking.status !== "accepted") return false;
  try {
    await cancelBooking({ bookingId, by: "musician", actorUserId: booking.musician.userId, now, afterDeadline: true });
  } catch (error) {
    if (error instanceof SettlementError) { log.warn({ bookingId, reason: error.message }, "Final lateness not settled yet"); return false; }
    throw error;
  }
  await issueStrike({ musicianId: booking.musicianId, bookingId, milestoneId, reason: "Missed the final delivery date", title: booking.title, now });
  await writeAuditLog({ event: "final_lateness_settled", category: "booking", level: "warn", targetType: "Booking", targetId: bookingId, metadata: { milestoneId } });
  return true;
}

/**
 * Run on a schedule: closes work that passed its final date, answers requests
 * for more time that the client left unanswered, and ends projects the client
 * stopped funding.
 */
export async function sweepLateness(now = new Date()) {
  const settled: string[] = [];

  // Single-payment projects past their final date and still undelivered.
  const projects = await prisma.booking.findMany({
    where: { source: "project_application", paymentStructure: { not: "milestone" }, status: "accepted", paymentStatus: "paid", deliveredAt: null },
    select: { id: true, dueDate: true, eventDate: true, createdAt: true },
  });
  for (const project of projects) {
    const ctx = await loadLateContext(project);
    if (now > ctx.dates.d2 && await settleFinalLateness(project.id, null, now)) settled.push(project.id);
  }

  // Funded milestones past their final date and not submitted.
  const milestones = await prisma.bookingMilestone.findMany({
    where: { status: "funded", booking: { status: "accepted" } },
    include: { booking: { include: { milestones: true } } },
  });
  for (const milestone of milestones) {
    const ctx = await loadLateContext(milestone.booking, milestone);
    if (now > ctx.dates.d2 && await settleFinalLateness(milestone.bookingId, milestone.id, now)) settled.push(milestone.bookingId);
  }

  const declined = await decideExpiredExtensions(now);

  // The client stopped funding: end the booking. Milestones already approved stay earned.
  const stalled = await prisma.bookingMilestone.findMany({
    where: { status: "pending", fundingDueAt: { lte: now }, booking: { status: "accepted" } },
    include: { booking: { select: { id: true, venue: { select: { userId: true } } } } },
  });
  const unfunded: string[] = [];
  for (const milestone of stalled) {
    try {
      await cancelBooking({ bookingId: milestone.booking.id, by: "venue", actorUserId: milestone.booking.venue.userId, now, afterDeadline: true });
      await writeAuditLog({ event: "milestone_funding_expired", category: "booking", level: "info", targetType: "Booking", targetId: milestone.booking.id, metadata: { milestoneId: milestone.id } });
      unfunded.push(milestone.booking.id);
    } catch (error) {
      if (!(error instanceof SettlementError)) log.error({ err: error, bookingId: milestone.booking.id }, "Couldn't close a booking that wasn't funded");
    }
  }
  return { settled, declinedExtensions: declined, unfunded };
}
