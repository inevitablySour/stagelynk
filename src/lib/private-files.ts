import { prisma } from "@/lib/db";
import { PAID_PAYMENT_STATUSES } from "@/lib/conversations";

/**
 * Private files: links a creative keeps off their public profile (stems,
 * unreleased demos, rough cuts). We only store the link; the file stays on
 * the creative's own Drive, Dropbox, Frame.io or similar.
 *
 * Who sees them is decided on the server, and the links are only ever
 * queried for a viewer who passes privateFileAccess(): the creative, a
 * client with a paid booking with them, or a creative they've matched with.
 */
export { MAX_PRIVATE_FILES, privateFileSchema, privateFilesSchema, safeExternalLink } from "@/lib/private-file-links";

export type PrivateFileAccess = "owner" | "booking" | "match";

/** Why this viewer may see the creative's private files, or null if they may not. */
export async function privateFileAccess(
  viewer: { id: string; role: string } | null | undefined,
  creative: { id: string; userId: string },
): Promise<PrivateFileAccess | null> {
  if (!viewer) return null;
  if (viewer.id === creative.userId) return "owner";

  if (viewer.role === "venue") {
    const booking = await prisma.booking.findFirst({
      where: { musicianId: creative.id, venue: { userId: viewer.id }, paymentStatus: { in: [...PAID_PAYMENT_STATUSES] } },
      select: { id: true },
    });
    return booking ? "booking" : null;
  }

  if (viewer.role === "musician") {
    const me = await prisma.musicianProfile.findUnique({ where: { userId: viewer.id }, select: { id: true } });
    if (!me) return null;
    const match = await prisma.p2PMatch.findFirst({
      where: { status: "mutual", OR: [{ musicianAId: me.id, musicianBId: creative.id }, { musicianAId: creative.id, musicianBId: me.id }] },
      select: { id: true },
    });
    return match ? "match" : null;
  }

  return null;
}
