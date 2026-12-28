import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { OPEN_DISPUTE_STATUSES } from "@/lib/admin-counts";

const OPEN_STATUSES = OPEN_DISPUTE_STATUSES;

export async function GET() {
  const session = await auth();
  if (!session?.user || session.user.role !== "admin") {
    return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 403 });
  }

  const disputes = await prisma.bookingDispute.findMany({
    where: { status: { in: [...OPEN_STATUSES] } },
    orderBy: { createdAt: "asc" },
    include: {
      booking: {
        select: {
          id: true,
          title: true,
          eventDate: true,
          totalChargeAmount: true,
          payoutStatus: true,
          // The paid charges, so the admin sees what a refund really returns (deposit and milestone plans have several).
          transactions: {
            where: { status: { in: ["paid", "partially_refunded"] }, providerPaymentId: { not: null } },
            select: { totalChargeAmount: true, refundedAmount: true, performanceFee: true, platformFeeAmount: true, artistPayoutAmount: true },
          },
          currency: true,
          musician: { select: { stageName: true } },
          venue: { select: { venueName: true } },
        },
      },
    },
  });

  const round2 = (n: number) => Math.round(n * 100) / 100;
  const data = disputes.map(({ booking: { transactions, ...booking }, ...dispute }) => ({
    ...dispute,
    booking: {
      ...booking,
      // Totals across every paid charge, matching how the resolve endpoint refunds.
      paid: {
        charged: round2(transactions.reduce((sum, t) => sum + t.totalChargeAmount, 0)),
        refunded: round2(transactions.reduce((sum, t) => sum + t.refundedAmount, 0)),
        refundableBase: round2(transactions.reduce((sum, t) => sum + t.performanceFee + t.platformFeeAmount, 0)),
        artistPayout: round2(transactions.reduce((sum, t) => sum + t.artistPayoutAmount, 0)),
      },
    },
  }));

  return NextResponse.json({ success: true, data });
}
