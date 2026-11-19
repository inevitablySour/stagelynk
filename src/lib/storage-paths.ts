/** Buckets this app writes user uploads into. */
export const UPLOAD_BUCKETS = ["profile-media", "release-audio"] as const;
export type UploadBucket = (typeof UPLOAD_BUCKETS)[number];

/** Per-artist ceiling for uploaded audio previews. */
export const AUDIO_QUOTA_BYTES = 50 * 1024 * 1024;

/** Maps one of our public storage URLs back to its bucket and object path. */
export function storedFileFromUrl(url: string | null | undefined): { bucket: UploadBucket; path: string } | null {
  if (!url) return null;
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!base) return null;
  for (const bucket of UPLOAD_BUCKETS) {
    const prefix = `${base.replace(/\/$/, "")}/storage/v1/object/public/${bucket}/`;
    if (url.startsWith(prefix)) {
      const path = decodeURIComponent(url.slice(prefix.length).split("?")[0]);
      return path && !path.includes("..") ? { bucket, path } : null;
    }
  }
  return null;
}
