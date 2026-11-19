"use client";

import { useRef, useState } from "react";
import { Loader2, Music } from "lucide-react";
import { Button } from "@/components/ui/button";

export function AudioUploadButton({ onUploaded, hasFile }: { onUploaded: (url: string) => void; hasFile?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handle(file: File | undefined) {
    if (!file) return;
    setBusy(true); setError(null);
    try {
      const body = new FormData();
      body.append("file", file);
      const json = await (await fetch("/api/uploads/release-audio", { method: "POST", body })).json();
      if (!json.success) { setError(json.message ?? "Upload failed."); return; }
      onUploaded(json.data.url);
    } catch { setError("Upload failed. Try again."); } finally { setBusy(false); if (input.current) input.current.value = ""; }
  }

  return (
    <div>
      <input ref={input} type="file" accept="audio/mpeg,audio/mp4,audio/ogg,audio/wav,.mp3,.m4a,.ogg,.wav" className="sr-only" onChange={(e) => handle(e.target.files?.[0])} aria-label="Upload audio" />
      <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? <><Loader2 className="mr-1.5 h-4 w-4 animate-spin" />Uploading…</> : <><Music className="mr-1.5 h-4 w-4" />{hasFile ? "Replace audio" : "Upload audio"}</>}
      </Button>
      {error && <p role="alert" className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}
