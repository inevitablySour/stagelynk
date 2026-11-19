import { prisma } from "@/lib/db";
import { deleteOwnedFiles } from "@/lib/storage-cleanup";
import { storedFileFromUrl } from "@/lib/storage-paths";

/** True while any saved record still points at this uploaded file. */
export async function isUploadReferenced(url: string) {
  const [musicians, venues, albums, tracks] = await Promise.all([
    prisma.musicianProfile.count({ where: { OR: [{ profileImage: url }, { bannerImage: url }] } }),
    prisma.venueProfile.count({ where: { OR: [{ profileImage: url }, { bannerImage: url }] } }),
    prisma.album.count({ where: { coverArt: url } }),
    prisma.track.count({ where: { previewUrl: url } }),
  ]);
  return musicians + venues + albums + tracks > 0;
}

/**
 * Removes an upload the user abandoned before saving (replaced it with another
 * file, or removed the row it was for). Refuses if anything saved still uses it
 * and only ever touches files inside the user's own folder.
 */
export async function discardUnsavedUpload(ownerId: string, url: string): Promise<boolean> {
  const file = storedFileFromUrl(url);
  if (!file || file.path.split("/")[0] !== ownerId) return false;
  if (await isUploadReferenced(url)) return false;
  await deleteOwnedFiles(ownerId, [url]);
  return true;
}
