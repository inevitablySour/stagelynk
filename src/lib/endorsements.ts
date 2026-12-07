import { randomBytes } from "node:crypto";
import { z } from "zod/v4";
import { prisma } from "@/lib/db";

export const INVITE_LIFETIME_MS = 60 * 24 * 60 * 60 * 1000;
/** Most endorsements waiting for approval on one link, so a link posted somewhere public can't be flooded. */
export const MAX_PENDING_PER_INVITE = 20;

export class EndorsementError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

export const submitSchema = z.object({
  name: z.string().trim().min(2, "Enter your name").max(80).optional(),
  email: z.email("Enter a valid email address").max(200).optional(),
  role: z.string().trim().max(80).default(""),
  relationship: z.string().trim().max(160).default(""),
  message: z.string().trim().min(20, "Write at least a couple of sentences (20 characters)").max(1200),
});

export const newInviteToken = () => randomBytes(24).toString("base64url");

export async function createInvite(musicianId: string, audience: "members" | "anyone", label: string, now = new Date()) {
  return prisma.endorsementInvite.create({
    data: { musicianId, token: newInviteToken(), audience, label: label.trim().slice(0, 80), expiresAt: new Date(now.getTime() + INVITE_LIFETIME_MS) },
  });
}

/** A usable invite, or the reason it can't be used. */
export async function loadInvite(token: string, now = new Date()) {
  const invite = await prisma.endorsementInvite.findUnique({ where: { token }, include: { musician: { select: { id: true, stageName: true, userId: true, user: { select: { deletedAt: true } } } } } });
  if (!invite || invite.musician.user.deletedAt) return { error: "not_found" as const };
  if (invite.revokedAt) return { error: "revoked" as const };
  if (invite.expiresAt <= now) return { error: "expired" as const };
  return { invite };
}

/** Whether this account has a completed booking with the artist on the platform. */
async function workedTogether(userId: string, musicianId: string, artistUserId: string) {
  const count = await prisma.booking.count({
    where: { status: "completed", OR: [{ musicianId, venue: { userId } }, { musician: { userId }, venue: { userId: artistUserId } }] },
  });
  return count > 0;
}

export async function submitEndorsement(token: string, input: z.infer<typeof submitSchema>, user: { id: string; name?: string | null } | null) {
  const loaded = await loadInvite(token);
  if ("error" in loaded) throw new EndorsementError(loaded.error === "expired" ? "This invite link has expired." : "This invite link isn't valid.", 404);
  const { invite } = loaded;
  const artist = invite.musician;
  if (invite.audience === "members" && !user) throw new EndorsementError("This artist asked for endorsements from IndieCentral members. Log in or sign up first.", 401);
  if (user && user.id === artist.userId) throw new EndorsementError("You can't endorse yourself.", 403);
  const endorserName = (input.name ?? user?.name ?? "").trim();
  if (endorserName.length < 2) throw new EndorsementError("Enter your name.");
  if (!user && !input.email) throw new EndorsementError("Enter your email address so the artist knows who you are. It won't be shown publicly.");

  if (user && await prisma.endorsement.findFirst({ where: { musicianId: artist.id, endorserUserId: user.id }, select: { id: true } })) {
    throw new EndorsementError("You've already sent an endorsement to this artist.", 409);
  }
  if (!user && input.email && await prisma.endorsement.findFirst({ where: { musicianId: artist.id, endorserEmail: input.email.toLowerCase() }, select: { id: true } })) {
    throw new EndorsementError("You've already sent an endorsement to this artist.", 409);
  }
  if (await prisma.endorsement.count({ where: { inviteId: invite.id, status: "pending" } }) >= MAX_PENDING_PER_INVITE) {
    throw new EndorsementError("This link has too many endorsements waiting. Ask the artist to review them first.", 429);
  }
  return prisma.endorsement.create({
    data: {
      musicianId: artist.id, inviteId: invite.id, endorserUserId: user?.id ?? null, endorserName,
      endorserEmail: user ? null : input.email!.toLowerCase(), endorserRole: input.role, relationship: input.relationship, message: input.message,
      workedTogether: user ? await workedTogether(user.id, artist.id, artist.userId) : false,
    },
  });
}

/** What visitors see: approved endorsements, never the endorser's email. Off-site ones are flagged as unconfirmed. */
export async function publicEndorsements(musicianId: string) {
  const rows = await prisma.endorsement.findMany({ where: { musicianId, status: "approved" }, orderBy: { approvedAt: "desc" }, take: 30 });
  return rows.map((e) => ({
    id: e.id, name: e.endorserName, role: e.endorserRole, relationship: e.relationship, message: e.message,
    verified: e.endorserUserId !== null, workedTogether: e.workedTogether, createdAt: e.createdAt.toISOString(),
  }));
}
export type PublicEndorsement = Awaited<ReturnType<typeof publicEndorsements>>[number];
