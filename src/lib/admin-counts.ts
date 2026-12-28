import { prisma } from "@/lib/db";

/** Dispute states that still need an admin decision. */
export const OPEN_DISPUTE_STATUSES = ["pending_response", "accepted", "declined", "auto_resolved", "escalated"] as const;

/** What needs admin attention, for the admin menu. */
export async function adminCounts() {
  const [disputes, chargebacks] = await Promise.all([
    prisma.bookingDispute.count({ where: { status: { in: [...OPEN_DISPUTE_STATUSES] } } }),
    // Payouts stay frozen until a chargeback is settled, so frozen ones are the open ones.
    prisma.booking.count({ where: { chargebackAt: { not: null }, payoutsFrozenAt: { not: null } } }),
  ]);
  return { disputes, chargebacks };
}
