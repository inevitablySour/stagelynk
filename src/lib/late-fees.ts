/**
 * Late delivery rules, as pure functions so they are easy to test and stay the
 * same everywhere.
 *
 * A late fee comes out of what the creative earns and goes back to the client.
 * It grows with the days late, up to 20% of the amount at stake, over a window
 * that scales with how long the work was meant to take. There are three
 * stages: past the original date (stage 1), past the first extension (stage 2,
 * a second fee of the same size) and past the second extension (stage 3: the
 * client is refunded in full and the creative gets a strike). The client can
 * waive stage 1 and stage 2 separately.
 */

export const DAY_MS = 24 * 60 * 60 * 1000;
export const LATE_FEE_MAX = 0.2;
/** The full fee builds up over this share of the work's length... */
export const LATE_WINDOW_SHARE = 0.5;
/** ...but never over fewer than this many days or more than this many. */
export const LATE_WINDOW_MIN_DAYS = 2;
export const LATE_WINDOW_MAX_DAYS = 30;
export const MAX_EXTENSIONS = 2;

const round2 = (value: number) => Math.round(value * 100) / 100;

/** Days over which the full late fee builds up for work expected to take `lengthDays`. */
export function lateWindowDays(lengthDays: number) {
  return Math.min(LATE_WINDOW_MAX_DAYS, Math.max(LATE_WINDOW_MIN_DAYS, Math.ceil(Math.max(0, lengthDays) * LATE_WINDOW_SHARE)));
}

/** Whole days between two moments, zero if `at` is not after `from`. */
export function wholeDaysLate(at: Date, from: Date) {
  return Math.max(0, Math.floor((at.getTime() - from.getTime()) / DAY_MS));
}

/** The fee for one stage of lateness, as a share of the amount at stake (0 to 0.2). */
export function stageFee(lateDays: number, windowDays: number) {
  return round2(LATE_FEE_MAX * Math.min(1, Math.max(0, lateDays) / windowDays));
}

export interface LateDates {
  /** The original deadline. */
  d0: Date;
  /** The first extension, or the original deadline plus one window if none was accepted. */
  d1: Date;
  /** The second extension, or d1 plus one window if none was accepted. */
  d2: Date;
}

/** The three dates the stages run to, from the original deadline and any accepted extensions (oldest first). */
export function lateDates(originalDue: Date, acceptedExtensions: Date[], windowDays: number): LateDates {
  const window = windowDays * DAY_MS;
  const d1 = acceptedExtensions[0] ?? new Date(originalDue.getTime() + window);
  const d2 = acceptedExtensions[1] ?? new Date(d1.getTime() + window);
  return { d0: originalDue, d1, d2 };
}

/** 0 = on time, 1 = past the original date, 2 = past the first extension, 3 = past the final date. */
export function lateStage(at: Date, dates: LateDates): 0 | 1 | 2 | 3 {
  if (at <= dates.d0) return 0;
  if (at <= dates.d1) return 1;
  if (at <= dates.d2) return 2;
  return 3;
}

export interface LateFeeResult {
  stage: 0 | 1 | 2 | 3;
  lateDays: number;
  /** Share of the amount at stake that goes back to the client (0 to 1). */
  percent: number;
  /** Stage 3: refund everything and give the creative a strike. */
  final: boolean;
}

/** The late fee for work handed in at `deliveredAt`. `waivedStages` are the stages the client waived. */
export function lateFee(params: { deliveredAt: Date; dates: LateDates; windowDays: number; waivedStages?: number[] }): LateFeeResult {
  const stage = lateStage(params.deliveredAt, params.dates);
  const lateDays = wholeDaysLate(params.deliveredAt, params.dates.d0);
  if (stage === 3) return { stage, lateDays, percent: 1, final: true };
  if (stage === 0) return { stage, lateDays: 0, percent: 0, final: false };
  const each = stageFee(lateDays, params.windowDays);
  const waived = new Set(params.waivedStages ?? []);
  let percent = 0;
  for (let s = 1; s <= stage; s++) if (!waived.has(s)) percent += each;
  return { stage, lateDays, percent: round2(percent), final: false };
}

export type ExtensionCheck = { ok: true; round: number } | { ok: false; message: string };

/** Whether a creative can ask for more time, and for which round. */
export function checkExtensionRequest(params: {
  newDate: Date;
  /** The deadline the creative is currently working to. */
  currentDue: Date;
  originalDue: Date;
  /** When the work began (accepted or funded), to know how long it was meant to take. */
  start: Date;
  acceptedCount: number;
  hasPending: boolean;
  dates: LateDates;
  now?: Date;
}): ExtensionCheck {
  const now = params.now ?? new Date();
  if (params.hasPending) return { ok: false, message: "You already have a request for more time waiting for the client." };
  if (params.acceptedCount >= MAX_EXTENSIONS) return { ok: false, message: "You've used both extensions. There is no more time that can be added." };
  if (lateStage(now, params.dates) >= 3) return { ok: false, message: "The final date has passed." };
  if (params.newDate <= params.currentDue) return { ok: false, message: "The new date has to be after your current deadline." };
  const lengthMs = Math.max(DAY_MS, params.originalDue.getTime() - params.start.getTime());
  if (params.newDate.getTime() - params.currentDue.getTime() > lengthMs) return { ok: false, message: "An extension can be at most as long as the original project." };
  return { ok: true, round: params.acceptedCount + 1 };
}
