import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getLogger } from "@/lib/logger";
import { releaseDueMilestonePayouts } from "@/lib/milestones";
import { releasePayoutForBooking, releaseReserveForBooking, PayoutReleaseError } from "@/lib/payout-release";

const log = getLogger("cron-payout-release");

/**
 * Auto-releases payouts once a booking's payout date has passed (set from the
 * trust level of both sides: 7, 3 or 1 days after the event), for completed
 * bookings and for the earned part of cancelled ones. Skips anything with an
 * open dispute or frozen by a chargeback. Also pays out the reserved share of
 * large bookings after the reserve period. Called every 15 minutes by the
 * scheduled-jobs GitHub workflow.
 */
export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");
  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  }

  const dueBookings = await prisma.booking.findMany({
    where: {
      OR: [{ status: "completed" }, { status: "cancelled", cancellationSettledAt: { not: null } }],
      payoutStatus: "pending",
      // Milestone bookings are paid out milestone by milestone, below.
      paymentStructure: { not: "milestone" },
      payoutsFrozenAt: null,
      payoutReleaseAt: { lte: new Date() },
    },
    include: {
      musician: { include: { user: { select: { email: true } } } },
      venue: { select: { venueName: true } },
      disputes: { where: { status: { notIn: ["resolved_refund_full", "resolved_refund_partial", "resolved_no_refund"] } } },
    },
  });

  let releasedCount = 0;
  let skippedForDisputeCount = 0;

  for (const booking of dueBookings) {
    if (booking.disputes.length > 0) {
      skippedForDisputeCount++;
      continue;
    }

    try {
      await releasePayoutForBooking(booking, { event: "payout_released_auto" });
      releasedCount++;
    } catch (error) {
      if (error instanceof PayoutReleaseError) {
        log.warn({ bookingId: booking.id, reason: error.message }, "Skipped auto-release");
        continue;
      }
      log.error({ err: error, bookingId: booking.id }, "Failed to auto-release payout");
    }
  }

  const dueReserves = await prisma.booking.findMany({
    where: { payoutStatus: "paid", payoutReserveAmount: { gt: 0 }, payoutReserveReleasedAt: null, payoutsFrozenAt: null, chargebackAt: null, payoutReserveReleaseAt: { lte: new Date() } },
    include: { musician: { include: { user: { select: { email: true } } } }, venue: { select: { venueName: true } } },
  });
  let reservesReleased = 0;
  for (const booking of dueReserves) {
    try {
      if (await releaseReserveForBooking(booking)) reservesReleased++;
    } catch (error) {
      if (error instanceof PayoutReleaseError) {
        log.warn({ bookingId: booking.id, reason: error.message }, "Skipped reserve release");
        continue;
      }
      log.error({ err: error, bookingId: booking.id }, "Failed to release payout reserve");
    }
  }

  const milestonesReleased = await releaseDueMilestonePayouts();

  return NextResponse.json({ success: true, releasedCount, skippedForDisputeCount, reservesReleased, milestonesReleased });
}
