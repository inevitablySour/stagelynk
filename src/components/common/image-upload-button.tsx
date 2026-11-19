"use client";

import { useRef, useState } from "react";
import { ImagePlus, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { discardUpload } from "@/lib/upload-client";

const MAX_EDGE = 1800;

/** Shrinks big phone photos in the browser so uploads stay quick and under the size limit. */
async function downscale(file: File): Promise<Blob> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return file;
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return file;
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size < 1_500_000) return file;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob ?? file), "image/jpeg", 0.88));
}

export function ImageUploadButton({ kind, onUploaded, label = "Upload image", current }: { kind: "profile" | "banner" | "cover"; onUploaded: (url: string) => void; label?: string; current?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handle(file: File | undefined) {
    if (!file) return;
    setBusy(true); setError(null);
    try {
      const blob = await downscale(file);
      const body = new FormData();
      body.append("file", blob, file.name.replace(/\.\w+$/, "") + (blob.type === "image/jpeg" ? ".jpg" : ""));
      body.append("kind", kind);
      const json = await (await fetch("/api/uploads/profile-image", { method: "POST", body })).json();
      if (!json.success) { setError(json.message ?? "Upload failed."); return; }
      // The image being replaced was never saved, so it would otherwise stay in storage forever.
      discardUpload("/api/uploads/profile-image", current);
      onUploaded(json.data.url);
    } catch { setError("Upload failed. Try again."); } finally { setBusy(false); if (input.current) input.current.value = ""; }
  }

  return (
    <div>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => handle(e.target.files?.[0])} aria-label={label} />
      <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? <><Loader2 className="mr-1.5 h-4 w-4 animate-spin" />Uploading…</> : <><ImagePlus className="mr-1.5 h-4 w-4" />{label}</>}
      </Button>
      {error && <p role="alert" className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}
