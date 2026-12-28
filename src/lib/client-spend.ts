import { prisma } from "@/lib/db";

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * What a client has actually spent, from every charge on their bookings
 * (deposits, balances, milestones), less refunds. Shared by the overview and Bookings
 * so both always show the same figure.
 */
export async function clientSpend(venueId: string) {
  const charges = await prisma.marketplaceTransaction.findMany({
    where: { booking: { venueId }, status: { in: ["paid", "partially_refunded", "refunded"] } },
    select: { performanceFee: true, platformFeeAmount: true, processorFeeEstimate: true, totalChargeAmount: true, refundedAmount: true },
  });
  const sum = (pick: (t: (typeof charges)[number]) => number) => round2(charges.reduce((acc, t) => acc + pick(t), 0));
  const charged = sum((t) => t.totalChargeAmount);
  const refunded = sum((t) => t.refundedAmount);
  return {
    toCreatives: sum((t) => t.performanceFee),
    fees: sum((t) => t.platformFeeAmount + t.processorFeeEstimate),
    refunded,
    net: round2(charged - refunded),
  };
}
