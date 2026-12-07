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

// Project work (a mix, an edit, a commission) has no event date to count back
// from, so what the client gets back depends on how much of the project's time
// has gone by. This is a stand-in for how much work is done: neither side can
// change it, and disputes cover the exceptions.
export const PROJECT_FREE_CANCEL_HOURS = 48;
/** Share of the project window that has passed -> share of the payment the creative keeps. */
export const PROJECT_KEPT_STEPS = [
  { passedUpTo: 0.25, kept: 0.25 },
  { passedUpTo: 0.5, kept: 0.5 },
  { passedUpTo: 0.75, kept: 0.75 },
] as const;

export interface ProjectTiming {
  /** When the project was accepted and paid. */
  acceptedAt: Date;
  /** The deadline. */
  dueAt: Date;
  /** When the creative marked the work as started, if they did. */
  startedAt?: Date | null;
}

export type ProjectRefund = { ratio: number; kept: number; reason: "project_free_window" | "project_share_kept" };

/** Share refunded to the client when they cancel a project, and the share the creative keeps. */
export function projectRefund(timing: ProjectTiming, now = new Date()): ProjectRefund {
  const sinceAccepted = now.getTime() - timing.acceptedAt.getTime();
  const freeWindowOpen = sinceAccepted <= PROJECT_FREE_CANCEL_HOURS * 60 * 60 * 1000 && !timing.startedAt;
  if (freeWindowOpen) return { ratio: 1, kept: 0, reason: "project_free_window" };

  const window = timing.dueAt.getTime() - timing.acceptedAt.getTime();
  const passed = window <= 0 ? 1 : Math.min(1, Math.max(0, sinceAccepted / window));
  const step = PROJECT_KEPT_STEPS.find((s) => passed < s.passedUpTo);
  const kept = step ? step.kept : 1;
  return { ratio: round2(1 - kept), kept, reason: "project_share_kept" };
}

/** A single-payment project booking, as opposed to an event or a milestone project. */
export const isTimedProject = (booking: { source: string; paymentStructure: string }) =>
  booking.source === "project_application" && booking.paymentStructure !== "milestone";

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
