import { randomInt } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { siteUrl } from "@/lib/site-url";

/**
 * Short public links: /a/<handle> for a creative's profile and /c/<code> for a
 * client's open call. Both redirect to the full page, so the full URLs stay the
 * canonical ones for search engines and link previews.
 */

const HANDLE_MAX = 30;

/** "Beyoncé & The Band!" -> "beyonce-the-band". Empty when nothing usable is left. */
export function slugifyHandle(name: string) {
  return name
    .normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, HANDLE_MAX)
    .replace(/-+$/g, "");
}

// No 0/o, 1/l/i: codes are sometimes read aloud or typed from a poster.
const CODE_ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";
export function newShareCode(length = 7) {
  return Array.from({ length }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
}

const isUniqueClash = (error: unknown) => error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

/** Handles worth trying for a name, best first: the plain slug, then numbered, then random. */
export function handleCandidates(stageName: string) {
  const base = slugifyHandle(stageName) || "creative";
  // Leave room for the suffix so every candidate stays within the limit.
  const cut = (room: number) => base.slice(0, HANDLE_MAX - room).replace(/-+$/g, "");
  return [base, ...[2, 3, 4, 5, 6, 7, 8, 9].map((n) => `${cut(2)}-${n}`), `${cut(5)}-${newShareCode(4)}`, `${cut(7)}-${newShareCode(6)}`];
}

/** The creative's short handle, made from their stage name the first time it's asked for. */
export async function ensureShareHandle(profile: { id: string; stageName: string; shareHandle: string | null }) {
  if (profile.shareHandle) return profile.shareHandle;
  for (const handle of handleCandidates(profile.stageName)) {
    try {
      // Only fill an empty handle, so two requests at once can't overwrite each other.
      const { count } = await prisma.musicianProfile.updateMany({ where: { id: profile.id, shareHandle: null }, data: { shareHandle: handle } });
      if (count === 1) return handle;
      const current = await prisma.musicianProfile.findUnique({ where: { id: profile.id }, select: { shareHandle: true } });
      if (current?.shareHandle) return current.shareHandle;
    } catch (error) {
      if (!isUniqueClash(error)) throw error;
    }
  }
  return null;
}

/** A code for a new open call. Retries on the rare clash. */
export async function uniqueJobShareCode() {
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = newShareCode(attempt < 3 ? 7 : 9);
    if (!(await prisma.jobListing.findUnique({ where: { shareCode: code }, select: { id: true } }))) return code;
  }
  return newShareCode(12);
}

export const profileSharePath = (profile: { id: string; shareHandle: string | null }) =>
  profile.shareHandle ? `/a/${profile.shareHandle}` : `/artists/${profile.id}`;

export const callSharePath = (listing: { id: string; shareCode: string | null }) =>
  listing.shareCode ? `/c/${listing.shareCode}` : `/jobs/${listing.id}`;

export const shareUrl = (path: string) => siteUrl(path);
