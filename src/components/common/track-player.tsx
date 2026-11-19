"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Pause, Play } from "lucide-react";
import { cn } from "@/lib/utils";

/*
 * Plays short clips through the Web Audio API instead of an <audio> element.
 * Clips are small, so each one is fetched and decoded once on first play. This
 * avoids browsers that stay silent for unusual sample rates in a media element,
 * and makes seeking instant.
 */
let sharedContext: AudioContext | null = null;
const buffers = new Map<string, Promise<AudioBuffer>>();
let active: { token: symbol; stop: () => void } | null = null;

function loadBuffer(src: string) {
  let pending = buffers.get(src);
  if (!pending) {
    sharedContext ??= new AudioContext();
    const context = sharedContext;
    pending = fetch(src).then((r) => { if (!r.ok) throw new Error("fetch failed"); return r.arrayBuffer(); }).then((data) => context.decodeAudioData(data));
    pending.catch(() => buffers.delete(src));
    buffers.set(src, pending);
  }
  return pending;
}

/** A WAV header gives the length without downloading the whole clip. */
async function wavDuration(src: string): Promise<number | null> {
  try {
    const response = await fetch(src, { headers: { Range: "bytes=0-43" } });
    const header = new DataView(await response.arrayBuffer());
    if (header.byteLength < 44 || header.getUint32(0) !== 0x52494646) return null;
    const bytesPerSecond = header.getUint32(28, true);
    return bytesPerSecond > 0 ? header.getUint32(40, true) / bytesPerSecond : null;
  } catch { return null; }
}

const fmt = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

/** A small audio player styled to match the rest of the site. */
export function TrackPlayer({ src, title, className }: { src: string; title: string; className?: string }) {
  const [token] = useState(() => Symbol("track"));
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [failed, setFailed] = useState(false);
  const source = useRef<AudioBufferSourceNode | null>(null);
  const buffer = useRef<AudioBuffer | null>(null);
  const offset = useRef(0);
  const startedAt = useRef(0);
  const frame = useRef(0);

  useEffect(() => {
    let cancelled = false;
    wavDuration(src).then((value) => { if (!cancelled && value) setDuration(value); });
    return () => { cancelled = true; };
  }, [src]);

  const halt = useCallback((keepPosition: boolean) => {
    cancelAnimationFrame(frame.current);
    const node = source.current;
    source.current = null;
    if (node) { node.onended = null; try { node.stop(); } catch { /* already stopped */ } }
    if (sharedContext && node && keepPosition) offset.current = Math.min(buffer.current?.duration ?? 0, offset.current + (sharedContext.currentTime - startedAt.current));
    if (!keepPosition) offset.current = 0;
    setPlaying(false);
    setTime(offset.current);
    if (active?.token === token) active = null;
  }, [token]);

  useEffect(() => () => { halt(true); }, [halt]);

  const start = useCallback((from: number) => {
    const context = sharedContext;
    const data = buffer.current;
    if (!context || !data) return;
    const node = context.createBufferSource();
    node.buffer = data; node.connect(context.destination);
    node.onended = () => { if (source.current === node) { halt(false); } };
    offset.current = from; startedAt.current = context.currentTime;
    node.start(0, from);
    source.current = node; setPlaying(true);
    const tick = () => {
      if (source.current !== node) return;
      setTime(Math.min(data.duration, offset.current + (context.currentTime - startedAt.current)));
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  }, [halt]);

  async function toggle() {
    if (playing) { halt(true); return; }
    setFailed(false);
    try {
      if (!buffer.current) {
        setLoading(true);
        buffer.current = await loadBuffer(src);
        setDuration(buffer.current.duration);
      }
      await sharedContext?.resume();
      if (active && active.token !== token) active.stop();
      active = { token, stop: () => halt(true) };
      start(offset.current >= (buffer.current?.duration ?? 0) - 0.05 ? 0 : offset.current);
    } catch { setFailed(true); }
    finally { setLoading(false); }
  }

  function seek(next: number) {
    offset.current = next; setTime(next);
    if (source.current) { const node = source.current; node.onended = null; try { node.stop(); } catch { /* already stopped */ } source.current = null; start(next); }
  }

  const progress = duration > 0 ? (time / duration) * 100 : 0;

  return (
    <div className={cn("flex items-center gap-3 rounded-xl border border-line bg-page-muted px-3 py-2", className)}>
      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? `Pause ${title}` : `Play ${title}`}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent text-page transition-colors hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : playing ? <Pause className="h-4 w-4 fill-current" /> : <Play className="ml-0.5 h-4 w-4 fill-current" />}
      </button>
      <input
        type="range"
        aria-label={`Seek ${title}`}
        min={0}
        max={duration || 0}
        step={0.1}
        value={Math.min(time, duration || 0)}
        disabled={!duration}
        onChange={(e) => seek(Number(e.target.value))}
        className="track-seek min-w-0 flex-1"
        style={{ background: `linear-gradient(to right, var(--color-accent) ${progress}%, var(--color-line-strong) ${progress}%)` }}
      />
      <span className="w-[5.5rem] shrink-0 text-right text-xs tabular-nums text-muted">
        {failed ? "Can't play" : `${fmt(time)} / ${fmt(duration)}`}
      </span>
    </div>
  );
}
