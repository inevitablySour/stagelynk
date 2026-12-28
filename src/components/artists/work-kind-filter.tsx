"use client";

import { useState, type ReactNode } from "react";

type Kind = "all" | "audio" | "video";

/**
 * "All / Listen / Watch" over a profile's works. The works themselves are
 * rendered on the server; each is wrapped in <WorkKindItem> and hidden with
 * CSS, so filtering never reloads a player that is already playing.
 * Shown only when there is something to choose between.
 */
export function WorkKindFilter({ counts, children }: { counts: { audio: number; video: number }; children: ReactNode }) {
  const [kind, setKind] = useState<Kind>("all");
  const options: [Kind, string, number][] = [["all", "All", counts.audio + counts.video], ["audio", "Listen", counts.audio], ["video", "Watch", counts.video]];
  return (
    <div data-filter={kind} className="group/works space-y-6">
      {counts.audio > 0 && counts.video > 0 && (
        <div role="group" aria-label="Show works" className="flex flex-wrap gap-1.5">
          {options.map(([value, label, count]) => (
            <button key={value} type="button" aria-pressed={kind === value} onClick={() => setKind(value)}
              className={`rounded-full border px-3 py-1 text-sm font-medium transition-colors pointer-coarse:py-2 ${kind === value ? "border-brand bg-brand-fill text-on-brand" : "border-line text-muted hover:text-ink"}`}>
              {label} <span className="tabular-nums opacity-80">{count}</span>
            </button>
          ))}
        </div>
      )}
      {children}
    </div>
  );
}

export function WorkKindItem({ kind, children }: { kind: "audio" | "video"; children: ReactNode }) {
  return <div className={kind === "audio" ? "group-data-[filter=video]/works:hidden" : "group-data-[filter=audio]/works:hidden"}>{children}</div>;
}
