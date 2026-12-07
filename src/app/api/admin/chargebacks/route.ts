import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { prisma } from "@/lib/db";
import { disputesForBooking, summarizeDispute } from "@/lib/chargeback-evidence";

/** Bookings with a chargeback, with each dispute's live status and deadline from Stripe. */
export async function GET() {
  const { denied } = await requireAdmin();
  if (denied) return denied;
  const bookings = await prisma.booking.findMany({
    where: { chargebackAt: { not: null } }, orderBy: { chargebackAt: "asc" },
    select: { id: true, title: true, eventDate: true, currency: true, totalChargeAmount: true, chargebackAt: true, payoutStatus: true, musician: { select: { stageName: true } }, venue: { select: { venueName: true } } },
  });
  const rows = [];
  for (const b of bookings) rows.push({ ...b, disputes: (await disputesForBooking(b.id)).map(summarizeDispute) });
  return NextResponse.json({ success: true, data: rows });
}
