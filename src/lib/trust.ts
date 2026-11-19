/**
 * Trust levels for hirers and creators. A booking's payout timing follows the
 * less-trusted of the two sides, so a new account on either side means a
 * slower payout until it has a record of clean bookings.
 */

export type TrustLevel = "new" | "building" | "trusted";

export const TRUST_THRESHOLDS = {
  building: { cleanBookings: 3, successRate: 0.9 },
  trusted: { cleanBookings: 10, successRate: 0.95, volume: 3000 },
} as const;

/** Days after the event (or the cancellation) that a payout is held, by level. */
export const HOLD_DAYS: Record<TrustLevel, number> = { new: 7, building: 3, trusted: 1 };

/** Bookings at or above this amount keep part of the payout in reserve unless both sides are trusted. */
export const RESERVE_THRESHOLD = 1500;
export const RESERVE_SHARE = 0.2;
export const RESERVE_DAYS = 30;

export interface TrustBooking {
  /** Event date, used to ignore bookings from before the account's last adverse event. */
  eventDate: Date;
  fee: number;
  /** Completed with no dispute and no chargeback. */
  clean: boolean;
  /** Counts toward the success rate (completed, or cancelled by this account after acceptance). */
  counts: boolean;
}

export interface TrustInput {
  bookings: TrustBooking[];
  /** Most recent chargeback or dispute lost by this account, if any. Resets progress. */
  lastAdverseAt: Date | null;
}

export function computeTrustLevel({ bookings, lastAdverseAt }: TrustInput): { level: TrustLevel; clean: number; considered: number; volume: number } {
  const relevant = bookings.filter((b) => !lastAdverseAt || b.eventDate > lastAdverseAt);
  const clean = relevant.filter((b) => b.clean);
  const considered = relevant.filter((b) => b.counts || b.clean).length;
  const volume = clean.reduce((sum, b) => sum + b.fee, 0);
  const rate = considered > 0 ? clean.length / considered : 0;
  const { building, trusted } = TRUST_THRESHOLDS;
  let level: TrustLevel = "new";
  if (clean.length >= trusted.cleanBookings && rate >= trusted.successRate && volume >= trusted.volume) level = "trusted";
  else if (clean.length >= building.cleanBookings && rate >= building.successRate) level = "building";
  return { level, clean: clean.length, considered, volume };
}

const RANK: Record<TrustLevel, number> = { new: 0, building: 1, trusted: 2 };
export const lowerLevel = (a: TrustLevel, b: TrustLevel): TrustLevel => (RANK[a] <= RANK[b] ? a : b);

export interface PayoutTiming {
  level: TrustLevel;
  holdDays: number;
  releaseAt: Date;
  reserveShare: number;
  reserveReleaseAt: Date | null;
}

/** When a payout may go out, and how much of it stays in reserve, for a booking between two accounts. */
export function planPayoutTiming(params: { hirer: TrustLevel; creator: TrustLevel; fee: number; from: Date }): PayoutTiming {
  const level = lowerLevel(params.hirer, params.creator);
  const holdDays = HOLD_DAYS[level];
  const releaseAt = new Date(params.from.getTime() + holdDays * 24 * 60 * 60 * 1000);
  const reserve = params.fee >= RESERVE_THRESHOLD && level !== "trusted";
  return {
    level,
    holdDays,
    releaseAt,
    reserveShare: reserve ? RESERVE_SHARE : 0,
    reserveReleaseAt: reserve ? new Date(releaseAt.getTime() + RESERVE_DAYS * 24 * 60 * 60 * 1000) : null,
  };
}

/** Plain-language explanation shown next to a payout date. */
export function holdReason(level: TrustLevel, whoIsLimiting: "hirer" | "creator" | "both" | "none"): string {
  if (level === "trusted") return "Standard payout timing.";
  const side = whoIsLimiting === "hirer" ? "this client is" : whoIsLimiting === "creator" ? "this creator is" : "one of you is";
  const next = level === "new" ? "after 3 clean bookings, payouts move to 3 days" : "after 10 clean bookings and 95% success, payouts move to 1 day";
  return `Payout is held ${HOLD_DAYS[level]} days because ${side} new to ${"IndieCentral"}. This speeds up as accounts complete bookings without issues (${next}).`;
}
