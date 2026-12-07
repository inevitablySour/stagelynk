import { prisma } from "@/lib/db";
import { activeStrikeCount } from "@/lib/strikes";

/** A creative needs at least this many counted bookings in the last year before a score is shown. */
export const RELIABILITY_MIN_BOOKINGS = 5;
export const RELIABILITY_WINDOW_MS = 365 * 24 * 60 * 60 * 1000;

const WEIGHTS = { onTime: 35, severity: 20, response: 15, completion: 20, strikes: 10 } as const;

export interface ReliabilityInputs {
  /** Bookings that reached an outcome in the window: completed, or cancelled by the creative after the client had paid. */
  counted: number;
  completed: number;
  cancelledByCreator: number;
  /** Per completed booking: the late fee share that applied (0 when on time). */
  lateFees: number[];
  /** Hours the creative took to answer each direct request. */
  responseHours: number[];
  activeStrikes: number;
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** 0 to 100, or null while there isn't enough history. Parts without data are left out and the rest rescaled. */
export function computeReliability(input: ReliabilityInputs, minBookings = RELIABILITY_MIN_BOOKINGS): number | null {
  if (input.counted < minBookings) return null;
  const parts: { weight: number; value: number }[] = [];
  parts.push({ weight: WEIGHTS.completion, value: input.counted ? input.completed / input.counted : 1 });
  parts.push({ weight: WEIGHTS.strikes, value: clamp01((10 - 5 * input.activeStrikes) / 10) });
  if (input.lateFees.length) {
    parts.push({ weight: WEIGHTS.onTime, value: input.lateFees.filter((f) => f === 0).length / input.lateFees.length });
    // A late fee of 40% (the most it can reach) is the worst case.
    parts.push({ weight: WEIGHTS.severity, value: 1 - input.lateFees.reduce((sum, f) => sum + clamp01(f / 0.4), 0) / input.lateFees.length });
  }
  if (input.responseHours.length) {
    parts.push({ weight: WEIGHTS.response, value: input.responseHours.reduce((sum, h) => sum + (h <= 24 ? 1 : h <= 48 ? 0.5 : 0), 0) / input.responseHours.length });
  }
  const total = parts.reduce((sum, p) => sum + p.weight, 0);
  return Math.round(parts.reduce((sum, p) => sum + p.weight * p.value, 0) / total * 100);
}

/** The creative's score, or null if they don't have enough bookings yet. Kept apart from star ratings. */
export async function getReliability(musicianId: string, now = new Date()): Promise<number | null> {
  const since = new Date(now.getTime() - RELIABILITY_WINDOW_MS);
  const [musician, bookings, strikes] = await Promise.all([
    prisma.musicianProfile.findUnique({ where: { id: musicianId }, select: { userId: true } }),
    prisma.booking.findMany({
      where: {
        musicianId, OR: [
          { status: "completed", updatedAt: { gte: since } },
          { status: "cancelled", cancelledAt: { gte: since }, cancellationSettledAt: { not: null }, transactions: { some: {} } },
        ],
      },
      select: { status: true, cancelledByUserId: true, lateFeePercent: true, createdAt: true, creatorRespondedAt: true, source: true, milestones: { select: { lateFeePercent: true } } },
    }),
    activeStrikeCount(musicianId, now),
  ]);
  if (!musician) return null;
  const completed = bookings.filter((b) => b.status === "completed");
  const cancelledByCreator = bookings.filter((b) => b.status === "cancelled" && b.cancelledByUserId === musician.userId);
  // Cancellations by the client don't count against the creative.
  const counted = completed.length + cancelledByCreator.length;
  const responseHours = bookings
    .filter((b) => b.source === "direct_request" && b.creatorRespondedAt)
    .map((b) => (b.creatorRespondedAt!.getTime() - b.createdAt.getTime()) / 3600000);
  return computeReliability({
    counted, completed: completed.length, cancelledByCreator: cancelledByCreator.length,
    lateFees: completed.map((b) => Math.max(b.lateFeePercent, ...b.milestones.map((m) => m.lateFeePercent), 0)),
    responseHours, activeStrikes: strikes,
  });
}
