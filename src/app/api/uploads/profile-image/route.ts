import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { getLogger } from "@/lib/logger";
import { discardUnsavedUpload } from "@/lib/storage-references";

const log = getLogger("api-profile-image-upload");
const BUCKET = "profile-media";
const MAX_BYTES = 4 * 1024 * 1024;

/** Identifies an image from its first bytes, so a renamed file can't masquerade as one. */
function sniff(bytes: Uint8Array): { ext: string; mime: string } | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { ext: "jpg", mime: "image/jpeg" };
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return { ext: "png", mime: "image/png" };
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return { ext: "webp", mime: "image/webp" };
  return null;
}

let bucketReady: Promise<void> | null = null;
function ensureBucket() {
  bucketReady ??= (async () => {
    const { data } = await supabaseAdmin.storage.getBucket(BUCKET);
    if (!data) {
      const { error } = await supabaseAdmin.storage.createBucket(BUCKET, { public: true, fileSizeLimit: MAX_BYTES, allowedMimeTypes: ["image/jpeg", "image/png", "image/webp"] });
      if (error && !/already exists/i.test(error.message)) throw error;
    }
  })().catch((error) => { bucketReady = null; throw error; });
  return bucketReady;
}

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user || (session.user.role !== "musician" && session.user.role !== "venue")) {
    return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  }
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const rawKind = form?.get("kind");
  const kind = rawKind === "banner" ? "banner" : rawKind === "cover" ? "cover" : "profile";
  if (!(file instanceof File)) return NextResponse.json({ success: false, message: "Choose an image to upload." }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ success: false, message: "That image is over 4 MB. Try a smaller one." }, { status: 413 });

  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniff(bytes);
  if (!type) return NextResponse.json({ success: false, message: "Use a JPG, PNG or WebP image." }, { status: 415 });

  try {
    await ensureBucket();
    const path = `${session.user.id}/${kind}-${Date.now()}.${type.ext}`;
    const { error } = await supabaseAdmin.storage.from(BUCKET).upload(path, bytes, { contentType: type.mime, cacheControl: "31536000", upsert: false });
    if (error) throw error;
    const { data } = supabaseAdmin.storage.from(BUCKET).getPublicUrl(path);
    return NextResponse.json({ success: true, data: { url: data.publicUrl } });
  } catch (error) {
    log.error({ err: error }, "Profile image upload failed");
    return NextResponse.json({ success: false, message: "Couldn't upload that image right now." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const session = await auth();
  if (!session?.user || (session.user.role !== "musician" && session.user.role !== "venue")) {
    return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  }
  const body = await request.json().catch(() => null) as { url?: unknown } | null;
  if (typeof body?.url !== "string") return NextResponse.json({ success: false, message: "Missing url." }, { status: 400 });
  const removed = await discardUnsavedUpload(session.user.id, body.url);
  return NextResponse.json({ success: true, data: { removed } });
}
