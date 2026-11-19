import { prisma } from "@/lib/db";
import { computeTrustLevel, planPayoutTiming, type PayoutTiming, type TrustBooking, type TrustLevel } from "@/lib/trust";
import { combineEventDateAndEndTime } from "@/lib/event-datetime";

type Side = "hirer" | "creator";

/** Reads an account's booking history and works out its trust level. */
export async function loadTrust(side: Side, id: string) {
  const bookings = await prisma.booking.findMany({
    where: side === "hirer" ? { venueId: id } : { musicianId: id },
    select: {
      eventDate: true, fee: true, status: true, chargebackAt: true, cancelledByUserId: true, cancellationSettledAt: true,
      disputes: { select: { status: true, resolvedAt: true } },
      musician: { select: { userId: true } }, venue: { select: { userId: true } },
    },
  });
  const ownUserId = (b: (typeof bookings)[number]) => (side === "hirer" ? b.venue.userId : b.musician.userId);

  const history: TrustBooking[] = [];
  let lastAdverseAt: Date | null = null;
  const adverse = (when: Date | null | undefined) => { if (when && (!lastAdverseAt || when > lastAdverseAt)) lastAdverseAt = when; };

  for (const b of bookings) {
    const lostDispute = b.disputes.find((d) => d.resolvedAt && (side === "hirer" ? d.status === "resolved_no_refund" : d.status === "resolved_refund_full" || d.status === "resolved_refund_partial"));
    if (lostDispute) adverse(lostDispute.resolvedAt);
    // A chargeback is a hirer-side event; the creator did nothing wrong.
    if (side === "hirer" && b.chargebackAt) adverse(b.chargebackAt);

    const completed = b.status === "completed";
    const cancelledByOwner = b.status === "cancelled" && b.cancellationSettledAt && b.cancelledByUserId === ownUserId(b);
    if (!completed && !cancelledByOwner) continue;
    const clean = completed && !b.chargebackAt && b.disputes.length === 0;
    history.push({ eventDate: b.eventDate, fee: b.fee, clean, counts: true });
  }
  return computeTrustLevel({ bookings: history, lastAdverseAt });
}

export interface BookingPayoutPlan extends PayoutTiming {
  hirerLevel: TrustLevel;
  creatorLevel: TrustLevel;
  limiting: "hirer" | "creator" | "both" | "none";
}

/** Works out the payout timing for a booking from both sides' current trust levels. */
export async function planBookingPayout(booking: { venueId: string; musicianId: string; fee: number }, from: Date): Promise<BookingPayoutPlan> {
  const [hirer, creator] = await Promise.all([loadTrust("hirer", booking.venueId), loadTrust("creator", booking.musicianId)]);
  const timing = planPayoutTiming({ hirer: hirer.level, creator: creator.level, fee: booking.fee, from });
  const limiting = hirer.level === creator.level ? (timing.level === "trusted" ? "none" : "both") : hirer.level === timing.level ? "hirer" : "creator";
  return { ...timing, hirerLevel: hirer.level, creatorLevel: creator.level, limiting };
}

/** Payout date for a booking measured from when the event ends. */
export async function planEventPayout(booking: { venueId: string; musicianId: string; fee: number; eventDate: Date; endTime: string }) {
  return planBookingPayout(booking, combineEventDateAndEndTime(booking.eventDate, booking.endTime));
}

/** Booking fields that schedule the payout and any reserve, to be saved when a booking is marked complete. */
export async function payoutScheduleOnCompletion(
  booking: { venueId: string; musicianId: string; fee: number; eventDate: Date; endTime: string },
  completedAt = new Date()
) {
  const eventEnd = combineEventDateAndEndTime(booking.eventDate, booking.endTime);
  const plan = await planBookingPayout(booking, new Date(Math.max(eventEnd.getTime(), completedAt.getTime())));
  return {
    payoutReleaseAt: plan.releaseAt,
    payoutHoldDays: plan.holdDays,
    payoutReserveAmount: plan.reserveShare > 0 ? Math.round(booking.fee * plan.reserveShare * 100) / 100 : 0,
    payoutReserveReleaseAt: plan.reserveReleaseAt,
  };
}
