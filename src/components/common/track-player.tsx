"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Pause, Play } from "lucide-react";
import { cn } from "@/lib/utils";

// Only one track plays at a time across the page.
let activeAudio: HTMLAudioElement | null = null;

const fmt = (seconds: number) => (Number.isFinite(seconds) ? `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}` : "0:00");

/** A small audio player styled to match the rest of the site. */
export function TrackPlayer({ src, title, className }: { src: string; title: string; className?: string }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => () => { if (activeAudio === audio.current) activeAudio = null; }, []);

  async function toggle() {
    const el = audio.current;
    if (!el) return;
    if (!el.paused) { el.pause(); return; }
    if (activeAudio && activeAudio !== el) activeAudio.pause();
    activeAudio = el;
    setFailed(false);
    try { await el.play(); } catch (error) {
      // A play request interrupted by pausing or navigating away is not a real failure.
      if ((error as DOMException)?.name !== "AbortError") setFailed(true);
    }
  }

  const progress = duration > 0 ? (time / duration) * 100 : 0;

  return (
    <div className={cn("flex items-center gap-3 rounded-xl border border-line bg-page-muted px-3 py-2", className)}>
      <audio
        ref={audio}
        src={src}
        preload="metadata"
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => { setPlaying(false); setTime(0); }}
        onWaiting={() => setLoading(true)}
        onPlaying={() => setLoading(false)}
        onCanPlay={() => setLoading(false)}
        onError={() => setFailed(true)}
      />
      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? `Pause ${title}` : `Play ${title}`}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent text-page transition-colors hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        {loading && playing ? <Loader2 className="h-4 w-4 animate-spin" /> : playing ? <Pause className="h-4 w-4 fill-current" /> : <Play className="ml-0.5 h-4 w-4 fill-current" />}
      </button>
      <input
        type="range"
        aria-label={`Seek ${title}`}
        min={0}
        max={duration || 0}
        step={0.1}
        value={Math.min(time, duration || 0)}
        disabled={!duration}
        onChange={(e) => { const next = Number(e.target.value); if (audio.current) audio.current.currentTime = next; setTime(next); }}
        className="track-seek min-w-0 flex-1"
        style={{ background: `linear-gradient(to right, var(--color-accent) ${progress}%, var(--color-line-strong) ${progress}%)` }}
      />
      <span className="w-[5.5rem] shrink-0 text-right text-xs tabular-nums text-muted">
        {failed ? "Can't play" : `${fmt(time)} / ${fmt(duration)}`}
      </span>
    </div>
  );
}
