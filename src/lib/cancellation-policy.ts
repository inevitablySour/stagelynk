/**
 * The cancellation and refund rules from the Terms of Service, as pure
 * functions so they are easy to test and to keep identical everywhere.
 *
 * Money rules:
 *  - A refund returns the booking amount plus the platform fee for the refunded
 *    share. The payment processor's own fee is never returned.
 *  - Platform fee is only kept on money that was actually earned.
 */

export const FULL_REFUND_DAYS = 14;
export const HALF_REFUND_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;
const round2 = (value: number) => Math.round(value * 100) / 100;

/** Share of what the client paid that comes back when the client cancels, by how far off the event is. */
export function clientRefundRatio(eventStart: Date, now = new Date()): 1 | 0.5 | 0 {
  const daysAhead = (eventStart.getTime() - now.getTime()) / DAY_MS;
  if (daysAhead > FULL_REFUND_DAYS) return 1;
  if (daysAhead >= HALF_REFUND_DAYS) return 0.5;
  return 0;
}

export interface ChargeAmounts {
  performanceFee: number;
  platformFeeAmount: number;
  artistPayoutAmount: number;
  refundedAmount: number;
}

/** What can come back from one charge at all: the booking amount and platform fee, not the processing fee. */
export const refundableBase = (charge: Pick<ChargeAmounts, "performanceFee" | "platformFeeAmount">) =>
  round2(charge.performanceFee + charge.platformFeeAmount);

/** Amount to refund from one charge for a refund ratio. */
export const refundForRatio = (charge: Pick<ChargeAmounts, "performanceFee" | "platformFeeAmount">, ratio: number) =>
  round2(refundableBase(charge) * Math.min(1, Math.max(0, ratio)));

/** Share of a charge's earnings the creator still keeps after refunds (0 to 1). */
export function retainedShare(charge: Pick<ChargeAmounts, "performanceFee" | "platformFeeAmount" | "refundedAmount">): number {
  const base = refundableBase(charge);
  if (base <= 0) return 1;
  return Math.max(0, 1 - Math.min(1, charge.refundedAmount / base));
}

/** What the creator is owed from one charge once refunds are taken into account. */
export const payoutForCharge = (charge: ChargeAmounts) => round2(charge.artistPayoutAmount * retainedShare(charge));
