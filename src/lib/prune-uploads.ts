import { prisma } from "@/lib/db";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { storedFileFromUrl, UPLOAD_BUCKETS } from "@/lib/storage-paths";

/** Uploads younger than this are never touched, so a form someone is still filling in stays safe. */
export const ORPHAN_GRACE_MS = 24 * 60 * 60 * 1000;

/** A run that wants to delete more than this share of all files is treated as a bug, not a cleanup. */
const MAX_DELETE_SHARE = 0.5;
const MAX_DELETE_FLOOR = 25;

export interface PruneResult {
  applied: boolean;
  scanned: number;
  orphans: { path: string; bytes: number }[];
  deleted: number;
  aborted?: string;
}

async function referencedPaths() {
  const [musicians, venues, albums, tracks] = await Promise.all([
    prisma.musicianProfile.findMany({ select: { profileImage: true, bannerImage: true } }),
    prisma.venueProfile.findMany({ select: { profileImage: true, bannerImage: true } }),
    prisma.album.findMany({ select: { coverArt: true } }),
    prisma.track.findMany({ select: { previewUrl: true } }),
  ]);
  const urls = [
    ...musicians.flatMap((m) => [m.profileImage, m.bannerImage]),
    ...venues.flatMap((v) => [v.profileImage, v.bannerImage]),
    ...albums.map((a) => a.coverArt),
    ...tracks.map((t) => t.previewUrl),
  ];
  return new Set(urls.map((url) => storedFileFromUrl(url)).filter((f): f is NonNullable<typeof f> => Boolean(f)).map((f) => `${f.bucket}/${f.path}`));
}

async function listAll(bucket: string, prefix: string) {
  const items: { name: string; created_at?: string | null; updated_at?: string | null; metadata?: { size?: number } | null }[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabaseAdmin.storage.from(bucket).list(prefix, { limit: 1000, offset });
    if (error) throw error;
    items.push(...(data ?? []));
    if (!data || data.length < 1000) return items;
  }
}

/** Finds uploads that nothing references and, when `apply` is true, deletes them. */
export async function pruneOrphanedUploads({ apply }: { apply: boolean }): Promise<PruneResult> {
  // If this read fails we throw before deleting anything.
  const referenced = await referencedPaths();
  const result: PruneResult = { applied: apply, scanned: 0, orphans: [], deleted: 0 };
  const doomed = new Map<string, string[]>();

  for (const bucket of UPLOAD_BUCKETS) {
    let folders;
    try { folders = await listAll(bucket, ""); } catch { continue; } // bucket not created yet
    for (const folder of folders) {
      for (const file of await listAll(bucket, folder.name)) {
        result.scanned++;
        const path = `${folder.name}/${file.name}`;
        const created = new Date(file.created_at ?? file.updated_at ?? Date.now()).getTime();
        if (referenced.has(`${bucket}/${path}`) || Date.now() - created < ORPHAN_GRACE_MS || file.name.startsWith(".")) continue;
        result.orphans.push({ path: `${bucket}/${path}`, bytes: Number(file.metadata?.size ?? 0) });
        doomed.set(bucket, [...(doomed.get(bucket) ?? []), path]);
      }
    }
  }

  if (!apply) return result;
  if (result.orphans.length > Math.max(MAX_DELETE_FLOOR, result.scanned * MAX_DELETE_SHARE)) {
    result.aborted = `Refusing to delete ${result.orphans.length} of ${result.scanned} files in one run; check that references are being read correctly.`;
    return result;
  }
  for (const [bucket, paths] of doomed) {
    const { error } = await supabaseAdmin.storage.from(bucket).remove(paths);
    if (error) throw error;
    result.deleted += paths.length;
  }
  return result;
}
