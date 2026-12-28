/**
 * The one earnings model for creatives, shared by the overview, Bookings and Payouts.
 *
 * A creative always receives the agreed fee. The platform fee and card processing are
 * paid by the client on top, so they never appear as deductions here. Only a refund
 * reduces what the creative is owed, in proportion to the refunded share of what the
 * client paid for the fee and platform fee (the same rule as lib/cancellation-policy).
 */

const round2 = (n: number) => Math.round(n * 100) / 100;

export interface EarningsBooking {
  status: string;
  fee: number;
  payoutStatus?: string | null;
  refundedAmount?: number | null;
  platformFeeRate?: number | null;
}

/** What the creative is owed for one booking after any refund. */
export function owedForBooking(b: EarningsBooking): number {
  const base = b.fee * (1 + (b.platformFeeRate ?? 0.05));
  const refunded = b.refundedAmount ?? 0;
  const retained = base > 0 ? Math.max(0, 1 - Math.min(1, refunded / base)) : 1;
  return round2(b.fee * retained);
}

/** Confirmed work whose payout hasn't gone out yet. */
export function isAwaitingPayout(b: EarningsBooking): boolean {
  return (b.status === "accepted" || b.status === "completed") && b.payoutStatus !== "paid" && b.payoutStatus !== "cancelled";
}

export interface CreativeEarnings {
  /** Sent to the creative's bank (from payout records, net of any reversal). */
  paidOut: number;
  /** Agreed fees on confirmed bookings that haven't been paid out yet. */
  upcoming: number;
  total: number;
}

export function creativeEarnings(bookings: EarningsBooking[], payouts: { status: string; amount: number; reversedAmount?: number | null }[]): CreativeEarnings {
  const paidOut = round2(payouts.filter((p) => p.status === "paid").reduce((sum, p) => sum + p.amount - (p.reversedAmount ?? 0), 0));
  const upcoming = round2(bookings.filter(isAwaitingPayout).reduce((sum, b) => sum + owedForBooking(b), 0));
  return { paidOut, upcoming, total: round2(paidOut + upcoming) };
}
