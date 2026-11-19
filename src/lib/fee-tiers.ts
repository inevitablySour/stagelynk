import { prisma } from "@/lib/db";
import { DEFAULT_PLATFORM_FEE_RATE } from "@/lib/marketplace-fees";

/**
 * Volume-based platform fee for clients. A client's rate depends on how much
 * they have spent on completed, non-refunded bookings over the last 48 months,
 * so returning clients pay less. The rate is worked out when a booking is
 * requested and then stays on that booking.
 *
 * Right now every tier is the flat launch rate (5%), so nothing changes for
 * anyone. When pricing moves to the standard rate, edit this table only. For
 * example (not active):
 *   { fromSpend: 0, rate: 0.08 }, { fromSpend: 2500, rate: 0.065 },
 *   { fromSpend: 10000, rate: 0.05 }, { fromSpend: 30000, rate: 0.04 }
 * Keep the lowest rate above the cost of processing the payment.
 */
export const FEE_TIER_WINDOW_MONTHS = 48;
export const FEE_TIERS: readonly { fromSpend: number; rate: number }[] = [{ fromSpend: 0, rate: DEFAULT_PLATFORM_FEE_RATE }];

/** The rate for a given spend: the highest tier whose threshold has been reached. */
export function rateForSpend(spend: number, tiers = FEE_TIERS): number {
  let rate = tiers[0]?.rate ?? DEFAULT_PLATFORM_FEE_RATE;
  for (const tier of [...tiers].sort((a, b) => a.fromSpend - b.fromSpend)) if (spend >= tier.fromSpend) rate = tier.rate;
  return rate;
}

/** A client's spend over the pricing window: completed bookings that were not refunded. */
export async function clientSpend(venueId: string, now = new Date()): Promise<number> {
  const since = new Date(now);
  since.setMonth(since.getMonth() - FEE_TIER_WINDOW_MONTHS);
  const result = await prisma.booking.aggregate({
    where: { venueId, status: "completed", refundedAmount: 0, eventDate: { gte: since } },
    _sum: { fee: true },
  });
  return result._sum.fee ?? 0;
}

export async function platformFeeRateForVenue(venueId: string, now = new Date()): Promise<number> {
  if (FEE_TIERS.length <= 1) return rateForSpend(0);
  return rateForSpend(await clientSpend(venueId, now));
}
