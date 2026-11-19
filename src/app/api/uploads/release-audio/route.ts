import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { getLogger } from "@/lib/logger";
import { audioBytesUsed } from "@/lib/storage-cleanup";
import { discardUnsavedUpload } from "@/lib/storage-references";
import { AUDIO_QUOTA_BYTES } from "@/lib/storage-paths";

const log = getLogger("api-release-audio-upload");
const BUCKET = "release-audio";
const MAX_BYTES = 8 * 1024 * 1024;

/** Identifies audio from its first bytes, so a renamed file can't masquerade as one. */
function sniff(b: Uint8Array): { ext: string; mime: string } | null {
  if (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) return { ext: "mp3", mime: "audio/mpeg" };
  if (b[0] === 0xff && (b[1] & 0xe0) === 0xe0) return { ext: "mp3", mime: "audio/mpeg" };
  if (b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) return { ext: "m4a", mime: "audio/mp4" };
  if (b[0] === 0x4f && b[1] === 0x67 && b[2] === 0x67 && b[3] === 0x53) return { ext: "ogg", mime: "audio/ogg" };
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x41 && b[10] === 0x56 && b[11] === 0x45) return { ext: "wav", mime: "audio/wav" };
  return null;
}

let bucketReady: Promise<void> | null = null;
function ensureBucket() {
  bucketReady ??= (async () => {
    const { data } = await supabaseAdmin.storage.getBucket(BUCKET);
    if (!data) {
      const { error } = await supabaseAdmin.storage.createBucket(BUCKET, { public: true, fileSizeLimit: MAX_BYTES, allowedMimeTypes: ["audio/mpeg", "audio/mp4", "audio/ogg", "audio/wav"] });
      if (error && !/already exists/i.test(error.message)) throw error;
    }
  })().catch((error) => { bucketReady = null; throw error; });
  return bucketReady;
}

export async function GET() {
  const session = await auth();
  if (!session?.user || session.user.role !== "musician") {
    return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json({ success: true, data: { used: await audioBytesUsed(session.user.id), limit: AUDIO_QUOTA_BYTES } });
}

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user || session.user.role !== "musician") {
    return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  }
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ success: false, message: "Choose an audio file to upload." }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ success: false, message: "That clip is over 8 MB. Pick a shorter section." }, { status: 413 });

  const used = await audioBytesUsed(session.user.id);
  if (used + file.size > AUDIO_QUOTA_BYTES) {
    return NextResponse.json({ success: false, message: "You've reached your audio storage limit. Remove a release you no longer need, or use a shorter clip." }, { status: 413 });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniff(bytes);
  if (!type) return NextResponse.json({ success: false, message: "Use an MP3, M4A, OGG or WAV file." }, { status: 415 });

  try {
    await ensureBucket();
    const path = `${session.user.id}/track-${Date.now()}.${type.ext}`;
    const { error } = await supabaseAdmin.storage.from(BUCKET).upload(path, bytes, { contentType: type.mime, cacheControl: "31536000", upsert: false });
    if (error) throw error;
    return NextResponse.json({ success: true, data: { url: supabaseAdmin.storage.from(BUCKET).getPublicUrl(path).data.publicUrl } });
  } catch (error) {
    log.error({ err: error }, "Release audio upload failed");
    return NextResponse.json({ success: false, message: "Couldn't upload that file right now." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const session = await auth();
  if (!session?.user || session.user.role !== "musician") {
    return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  }
  const body = await request.json().catch(() => null) as { url?: unknown } | null;
  if (typeof body?.url !== "string") return NextResponse.json({ success: false, message: "Missing url." }, { status: 400 });
  const removed = await discardUnsavedUpload(session.user.id, body.url);
  return NextResponse.json({ success: true, data: { removed } });
}
