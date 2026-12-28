"use client";

import { useState } from "react";
import { Pause, Play } from "lucide-react";

/**
 * A slowly scrolling row of creative roles. It has a visible pause control
 * (WCAG 2.2.2: moving content that lasts over five seconds must be stoppable),
 * also pauses on hover, and stands still when reduced motion is requested.
 */
export function RoleMarquee({ roles }: { roles: string[] }) {
  const [paused, setPaused] = useState(false);
  return (
    <section aria-label="Creative roles on the platform" className="marquee relative border-b border-line bg-page-muted/60 py-3" data-paused={paused || undefined}>
      <ul className="sr-only">{roles.map((role) => <li key={role}>{role}</li>)}</ul>
      <div aria-hidden="true" className="overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_12%,black_88%,transparent)]">
        <div className="marquee-track flex w-max gap-3">
          {[...roles, ...roles].map((role, index) => (
            <span key={`${role}-${index}`} className="whitespace-nowrap rounded-full border border-line bg-surface px-4 py-2 text-sm text-muted">{role}</span>
          ))}
        </div>
      </div>
      <button
        type="button"
        onClick={() => setPaused((value) => !value)}
        aria-pressed={paused}
        aria-label={paused ? "Play the scrolling list of roles" : "Pause the scrolling list of roles"}
        className="absolute right-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-line bg-surface text-muted shadow-sm transition-colors hover:text-ink motion-reduce:hidden sm:right-4"
      >
        {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
      </button>
    </section>
  );
}
