import { supabaseAdmin } from "@/lib/supabase-admin";
import { getLogger } from "@/lib/logger";

import { UPLOAD_BUCKETS, storedFileFromUrl, type UploadBucket } from "@/lib/storage-paths";

const log = getLogger("storage-cleanup");

/**
 * Best-effort removal of uploaded files once nothing references them. Only
 * files inside the acting user's own folder are ever deleted, so a profile that
 * was pointed at someone else's file URL can't be used to delete it.
 */
export async function deleteOwnedFiles(ownerId: string, urls: (string | null | undefined)[]) {
  const byBucket = new Map<UploadBucket, string[]>();
  for (const url of new Set(urls)) {
    const file = storedFileFromUrl(url);
    if (!file || file.path.split("/")[0] !== ownerId) continue;
    byBucket.set(file.bucket, [...(byBucket.get(file.bucket) ?? []), file.path]);
  }
  for (const [bucket, paths] of byBucket) {
    const { error } = await supabaseAdmin.storage.from(bucket).remove(paths);
    if (error) log.warn({ err: error, bucket, count: paths.length }, "Couldn't remove stored files");
  }
}

/** Bytes of audio a user currently has stored. */
export async function audioBytesUsed(ownerId: string): Promise<number> {
  const { data, error } = await supabaseAdmin.storage.from("release-audio").list(ownerId, { limit: 1000 });
  if (error || !data) return 0;
  return data.reduce((sum, file) => sum + Number(file.metadata?.size ?? 0), 0);
}

/** Removes everything a user has uploaded, used when their account is closed. */
export async function purgeUserFiles(ownerId: string) {
  for (const bucket of UPLOAD_BUCKETS) {
    const { data, error } = await supabaseAdmin.storage.from(bucket).list(ownerId, { limit: 1000 });
    if (error || !data?.length) continue;
    const { error: removeError } = await supabaseAdmin.storage.from(bucket).remove(data.map((file) => `${ownerId}/${file.name}`));
    if (removeError) log.warn({ err: removeError, bucket }, "Couldn't purge a closed account's files");
  }
}
