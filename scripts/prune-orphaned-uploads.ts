/**
 * Lists user uploads that nothing references any more (a photo or clip that was
 * uploaded and then never saved, or replaced before saving) and removes them.
 *
 *   npx tsx scripts/prune-orphaned-uploads.ts           # dry run: only reports
 *   npx tsx scripts/prune-orphaned-uploads.ts --apply   # actually deletes
 *
 * Files younger than 24 hours are always kept, so an upload in progress is safe.
 */
import { prisma } from "../src/lib/db";
import { supabaseAdmin } from "../src/lib/supabase-admin";
import { storedFileFromUrl, UPLOAD_BUCKETS } from "../src/lib/storage-paths";

const GRACE_MS = 24 * 60 * 60 * 1000;
const apply = process.argv.includes("--apply");

async function referencedPaths() {
  const [musicians, venues, albums, tracks] = await Promise.all([
    prisma.musicianProfile.findMany({ select: { profileImage: true, bannerImage: true } }),
    prisma.venueProfile.findMany({ select: { profileImage: true } }),
    prisma.album.findMany({ select: { coverArt: true } }),
    prisma.track.findMany({ select: { previewUrl: true } }),
  ]);
  const urls = [
    ...musicians.flatMap((m) => [m.profileImage, m.bannerImage]),
    ...venues.map((v) => v.profileImage),
    ...albums.map((a) => a.coverArt),
    ...tracks.map((t) => t.previewUrl),
  ];
  return new Set(urls.map((url) => storedFileFromUrl(url)).filter(Boolean).map((f) => `${f!.bucket}/${f!.path}`));
}

async function main() {
  const referenced = await referencedPaths();
  let orphanBytes = 0, orphanCount = 0, kept = 0;
  for (const bucket of UPLOAD_BUCKETS) {
    const { data: folders, error } = await supabaseAdmin.storage.from(bucket).list("", { limit: 1000 });
    if (error || !folders) { console.log(`${bucket}: not found or unreadable (${error?.message ?? "no data"}), skipping`); continue; }
    const doomed: string[] = [];
    for (const folder of folders) {
      const { data: files } = await supabaseAdmin.storage.from(bucket).list(folder.name, { limit: 1000 });
      for (const file of files ?? []) {
        const path = `${folder.name}/${file.name}`;
        const age = Date.now() - new Date(file.created_at ?? file.updated_at ?? Date.now()).getTime();
        if (referenced.has(`${bucket}/${path}`) || age < GRACE_MS) { kept++; continue; }
        doomed.push(path); orphanCount++; orphanBytes += Number(file.metadata?.size ?? 0);
        console.log(`${apply ? "deleting" : "orphan"}: ${bucket}/${path}`);
      }
    }
    if (apply && doomed.length) {
      const { error: removeError } = await supabaseAdmin.storage.from(bucket).remove(doomed);
      if (removeError) throw removeError;
    }
  }
  console.log(`${apply ? "Deleted" : "Found"} ${orphanCount} orphaned file(s), ${(orphanBytes / 1048576).toFixed(2)} MB; kept ${kept}.${apply ? "" : " Dry run: pass --apply to delete."}`);
}

main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
