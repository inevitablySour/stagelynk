import { prisma } from "@/lib/db";
import { writeAuditLog } from "@/lib/audit-log";
import { sendStrikeIssuedEmail } from "@/lib/email-templates";
import { getLogger } from "@/lib/logger";

const log = getLogger("strikes");

/** Strikes expire after a year. */
export const STRIKE_LIFETIME_MS = 365 * 24 * 60 * 60 * 1000;
/** This many active strikes pause new bookings until an administrator reviews the account. */
export const STRIKES_BEFORE_PAUSE = 3;

export class AccountPausedError extends Error {
  constructor() { super("New bookings are paused on your account while our team reviews it. Contact support to find out more."); }
}

export const activeStrikeCount = (musicianId: string, now = new Date()) =>
  prisma.creatorStrike.count({ where: { musicianId, removedAt: null, expiresAt: { gt: now } } });

/** Throws if the creative's account is paused for review. Call before they take on new work. */
export async function assertNotPaused(musicianId: string) {
  const profile = await prisma.musicianProfile.findUnique({ where: { id: musicianId }, select: { strikePausedAt: true } });
  if (profile?.strikePausedAt) throw new AccountPausedError();
}

/** Records a strike, pauses the account at three, and tells the creative. */
export async function issueStrike(params: { musicianId: string; bookingId: string; milestoneId?: string | null; reason: string; title: string; now?: Date }) {
  const now = params.now ?? new Date();
  const strike = await prisma.creatorStrike.create({
    data: { musicianId: params.musicianId, bookingId: params.bookingId, milestoneId: params.milestoneId ?? null, reason: params.reason, expiresAt: new Date(now.getTime() + STRIKE_LIFETIME_MS) },
  });
  const active = await activeStrikeCount(params.musicianId, now);
  const paused = active >= STRIKES_BEFORE_PAUSE;
  const musician = await prisma.musicianProfile.update({
    where: { id: params.musicianId },
    data: paused ? { strikePausedAt: now } : {},
    select: { stageName: true, user: { select: { email: true } } },
  });
  await writeAuditLog({ event: "creator_strike_issued", category: "booking", level: "warn", targetType: "CreatorStrike", targetId: strike.id, metadata: { bookingId: params.bookingId, active, paused } });
  if (musician.user.email) {
    sendStrikeIssuedEmail({ email: musician.user.email, name: musician.stageName }, { title: params.title, activeStrikes: active, paused })
      .catch((err) => log.error({ err }, "Strike email failed"));
  }
  return { strike, active, paused };
}

/** An administrator removes a strike. If that brings the creative under the limit, the pause is lifted. */
export async function removeStrike(strikeId: string, adminUserId: string, now = new Date()) {
  const strike = await prisma.creatorStrike.update({ where: { id: strikeId }, data: { removedAt: now, removedByUserId: adminUserId } });
  const active = await activeStrikeCount(strike.musicianId, now);
  if (active < STRIKES_BEFORE_PAUSE) await prisma.musicianProfile.update({ where: { id: strike.musicianId }, data: { strikePausedAt: null } });
  await writeAuditLog({ event: "creator_strike_removed", category: "booking", level: "info", actorUserId: adminUserId, targetType: "CreatorStrike", targetId: strikeId });
  return { active };
}

/** An administrator lifts a pause after reviewing the account, without removing strikes. */
export async function clearPause(musicianId: string, adminUserId: string) {
  await prisma.musicianProfile.update({ where: { id: musicianId }, data: { strikePausedAt: null } });
  await writeAuditLog({ event: "creator_pause_cleared", category: "booking", level: "info", actorUserId: adminUserId, targetType: "MusicianProfile", targetId: musicianId });
}
