import { DAY_MS, lateDates, lateFee, lateStage, lateWindowDays, type LateDates, type LateFeeResult } from "@/lib/late-fees";

/** Pure (no database) description of how late a project or milestone is, safe to use in the browser too. */
export interface ExtensionLike { id: string; round: number; newDate: Date; reason: string; status: "pending" | "accepted" | "declined" }

export interface LateContext {
  originalDue: Date;
  /** When the work could begin, to size the late window. */
  start: Date;
  windowDays: number;
  dates: LateDates;
  /** The deadline the creative is working to now. */
  currentDue: Date;
  accepted: ExtensionLike[];
  pending: ExtensionLike | null;
  waivedStages: number[];
  stageAt: (at: Date) => 0 | 1 | 2 | 3;
}

export function buildLateContext(params: { originalDue: Date; start: Date; extensions: ExtensionLike[]; waivedStages: number[] }): LateContext {
  const lengthDays = Math.max(0, (params.originalDue.getTime() - params.start.getTime()) / DAY_MS);
  const windowDays = lateWindowDays(lengthDays);
  const accepted = params.extensions.filter((e) => e.status === "accepted").sort((a, b) => a.round - b.round);
  const dates = lateDates(params.originalDue, accepted.map((e) => e.newDate), windowDays);
  return {
    originalDue: params.originalDue, start: params.start, windowDays, dates,
    currentDue: accepted.length ? accepted[accepted.length - 1].newDate : params.originalDue,
    accepted,
    pending: params.extensions.find((e) => e.status === "pending") ?? null,
    waivedStages: params.waivedStages,
    stageAt: (at: Date) => lateStage(at, dates),
  };
}

export const lateFeeAt = (ctx: LateContext, at: Date): LateFeeResult => lateFee({ deliveredAt: at, dates: ctx.dates, windowDays: ctx.windowDays, waivedStages: ctx.waivedStages });

interface MilestoneLike { id: string; order: number; dueDate: Date | null; fundedAt: Date | null; approvedAt: Date | null }
interface BookingLike { dueDate: Date | null; eventDate: Date; createdAt: Date }

/** When a milestone is due and when its work could begin, with any days lost to late funding added back. */
export function milestoneTiming(booking: BookingLike, milestone: MilestoneLike, siblings: MilestoneLike[]) {
  const previous = siblings.filter((m) => m.order < milestone.order).sort((a, b) => a.order - b.order).pop();
  const base = milestone.dueDate ?? booking.dueDate ?? booking.eventDate;
  const start = previous?.dueDate ?? booking.createdAt;
  const availableAt = previous?.approvedAt ?? booking.createdAt;
  const shift = milestone.fundedAt ? Math.max(0, milestone.fundedAt.getTime() - availableAt.getTime()) : 0;
  return { originalDue: new Date(base.getTime() + shift), start };
}

export function projectTiming(booking: BookingLike) {
  return { originalDue: booking.dueDate ?? booking.eventDate, start: booking.createdAt };
}
