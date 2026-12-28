"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Music, Pause, Play, Scissors } from "lucide-react";
import { Button } from "@/components/ui/button";
import { discardUpload } from "@/lib/upload-client";
import { CLIP_LENGTHS, CLIP_SAMPLE_RATE, clampStart, computePeaks, encodeWav } from "@/lib/audio-clip";

const MAX_SOURCE_BYTES = 80 * 1024 * 1024;
const BARS = 240;
const fmt = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

/**
 * Pick a full track, choose the section visitors will hear, and upload only that
 * section. The full file never leaves the artist's device.
 */
export function AudioClipEditor({ onUploaded, hasFile, current }: { onUploaded: (url: string) => void; hasFile?: boolean; current?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const context = useRef<AudioContext | null>(null);
  const playing = useRef<AudioBufferSourceNode | null>(null);
  const [track, setTrack] = useState<{ buffer: AudioBuffer; peaks: number[]; name: string } | null>(null);
  const [length, setLength] = useState<number>(30);
  const [start, setStart] = useState(0);
  const [busy, setBusy] = useState<"reading" | "uploading" | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [usage, setUsage] = useState<{ used: number; limit: number } | null>(null);

  const stop = useCallback(() => { try { playing.current?.stop(); } catch { /* already stopped */ } playing.current = null; setIsPlaying(false); }, []);
  useEffect(() => () => { stop(); void context.current?.close(); }, [stop]);

  const effectiveLength = track ? Math.min(length, track.buffer.duration) : length;

  useEffect(() => {
    const el = canvas.current;
    if (!el || !track) return;
    const dpr = window.devicePixelRatio || 1;
    el.width = el.clientWidth * dpr; el.height = el.clientHeight * dpr;
    const ctx = el.getContext("2d");
    if (!ctx) return;
    const css = getComputedStyle(el);
    const muted = css.getPropertyValue("--color-line-strong").trim() || "#888";
    const brand = css.getPropertyValue("--color-accent").trim() || "#ff8b3d";
    ctx.clearRect(0, 0, el.width, el.height);
    const barWidth = el.width / BARS;
    const from = (start / track.buffer.duration) * BARS, to = ((start + effectiveLength) / track.buffer.duration) * BARS;
    track.peaks.forEach((peak, i) => {
      ctx.fillStyle = i >= from && i < to ? brand : muted;
      const h = Math.max(2 * dpr, peak * el.height * 0.9);
      ctx.fillRect(i * barWidth + 0.5, (el.height - h) / 2, Math.max(1, barWidth - 1), h);
    });
  }, [track, start, effectiveLength]);

  async function openFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (file.size > MAX_SOURCE_BYTES) { setError("That file is over 80 MB. Export a smaller version (an MP3 is fine)."); return; }
    setBusy("reading");
    try {
      context.current ??= new AudioContext();
      const buffer = await context.current.decodeAudioData(await file.arrayBuffer());
      setTrack({ buffer, peaks: computePeaks(buffer.getChannelData(0), BARS), name: file.name });
      setStart(clampStart(buffer.duration * 0.25, length, buffer.duration));
      fetch("/api/uploads/release-audio").then((r) => r.json()).then((j) => j.success && setUsage(j.data)).catch(() => {});
    } catch { setError("Couldn't read that audio file. Try an MP3, WAV, M4A or OGG."); }
    finally { setBusy(null); if (input.current) input.current.value = ""; }
  }

  function togglePreview() {
    if (!track || !context.current) return;
    if (isPlaying) { stop(); return; }
    const source = context.current.createBufferSource();
    source.buffer = track.buffer; source.connect(context.current.destination);
    source.onended = () => { if (playing.current === source) { playing.current = null; setIsPlaying(false); } };
    void context.current.resume();
    source.start(0, start, effectiveLength);
    playing.current = source; setIsPlaying(true);
  }

  async function useClip() {
    if (!track) return;
    stop(); setError(null); setBusy("uploading");
    try {
      // Rendering through an offline context mixes down to mono and resamples in one step.
      const frames = Math.round(effectiveLength * CLIP_SAMPLE_RATE);
      const offline = new OfflineAudioContext(1, frames, CLIP_SAMPLE_RATE);
      const source = offline.createBufferSource();
      source.buffer = track.buffer; source.connect(offline.destination);
      source.start(0, start, effectiveLength);
      const rendered = await offline.startRendering();
      const data = rendered.getChannelData(0);
      // Short fade in/out so the clip doesn't start or end with a click.
      const fade = Math.min(data.length / 4, Math.round(CLIP_SAMPLE_RATE * 0.03));
      for (let i = 0; i < fade; i++) { const g = i / fade; data[i] *= g; data[data.length - 1 - i] *= g; }
      const body = new FormData();
      body.append("file", new Blob([encodeWav(data, CLIP_SAMPLE_RATE)], { type: "audio/wav" }), "clip.wav");
      const json = await (await fetch("/api/uploads/release-audio", { method: "POST", body })).json();
      if (!json.success) { setError(json.message ?? "Upload failed."); return; }
      // The clip being replaced was never saved, so it would otherwise stay in storage forever.
      discardUpload("/api/uploads/release-audio", current);
      onUploaded(json.data.url);
      setTrack(null);
    } catch { setError("Couldn't create the clip. Try again."); }
    finally { setBusy(null); }
  }

  if (!track) {
    return (
      <div>
        <input ref={input} type="file" accept="audio/*,.mp3,.m4a,.wav,.ogg,.flac" className="sr-only" aria-label="Choose a full track" onChange={(e) => openFile(e.target.files?.[0])} />
        <Button type="button" variant="outline" size="sm" disabled={busy !== null} onClick={() => input.current?.click()}>
          {busy === "reading" ? <><Loader2 className="mr-1.5 h-4 w-4 animate-spin" />Reading track…</> : <><Music className="mr-1.5 h-4 w-4" />{hasFile ? "Choose a different clip" : "Add audio clip"}</>}
        </Button>
        {error && <p role="alert" className="mt-1 text-xs text-red-600">{error}</p>}
      </div>
    );
  }

  const duration = track.buffer.duration;
  return (
    <div className="w-full space-y-3 rounded-xl border border-line bg-surface-strong/30 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <p className="min-w-0 truncate font-medium text-ink"><Scissors className="mr-1.5 inline h-4 w-4 text-accent-ink" />{track.name}</p>
        <label className="flex items-center gap-2 text-xs text-muted">Clip length
          <select value={length} onChange={(e) => { const next = Number(e.target.value); setLength(next); setStart((s) => clampStart(s, next, duration)); }} className="h-8 rounded-lg border border-field bg-surface px-2 text-sm text-ink">
            {CLIP_LENGTHS.map((l) => <option key={l} value={l}>{l} seconds</option>)}
          </select>
        </label>
      </div>
      <canvas ref={canvas} className="h-20 w-full cursor-pointer touch-pan-y rounded-lg bg-page-muted" aria-hidden
        onPointerDown={(e) => {
          const node = e.currentTarget;
          const rect = node.getBoundingClientRect();
          const move = (x: number) => setStart(clampStart(((x - rect.left) / rect.width) * duration - effectiveLength / 2, effectiveLength, duration));
          const end = () => { node.onpointermove = null; node.onpointerup = null; node.onpointercancel = null; node.onlostpointercapture = null; };
          move(e.clientX);
          node.setPointerCapture(e.pointerId);
          node.onpointermove = (ev) => move(ev.clientX);
          node.onpointerup = end;
          node.onpointercancel = end;
          node.onlostpointercapture = end;
        }} />
      <input type="range" aria-label="Clip start" min={0} max={Math.max(0, duration - effectiveLength)} step={0.1} value={start} onChange={(e) => setStart(Number(e.target.value))} className="w-full accent-[var(--color-accent)]" />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={togglePreview}>{isPlaying ? <><Pause className="mr-1.5 h-4 w-4" />Stop</> : <><Play className="mr-1.5 h-4 w-4" />Preview</>}</Button>
        <span className="text-xs tabular-nums text-muted">{fmt(start)} – {fmt(start + effectiveLength)} of {fmt(duration)}</span>
        <span className="flex-1" />
        <Button type="button" variant="ghost" size="sm" disabled={busy !== null} onClick={() => { stop(); setTrack(null); }}>Cancel</Button>
        <Button type="button" size="sm" disabled={busy !== null} onClick={useClip}>{busy === "uploading" ? <><Loader2 className="mr-1.5 h-4 w-4 animate-spin" />Uploading…</> : "Use this clip"}</Button>
      </div>
      <p className="text-xs text-muted">Only this section is uploaded; your full track stays on your device.{usage ? ` Audio storage: ${(usage.used / 1048576).toFixed(1)} of ${Math.round(usage.limit / 1048576)} MB used.` : ""}</p>
      {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
    </div>
  );
}
