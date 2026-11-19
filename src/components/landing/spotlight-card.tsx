"use client";

import { useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/** A card with a soft light that follows the pointer. Purely decorative. */
export function SpotlightCard({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={ref}
      onPointerMove={(event) => {
        const node = ref.current;
        if (!node) return;
        const rect = node.getBoundingClientRect();
        node.style.setProperty("--spot-x", `${event.clientX - rect.left}px`);
        node.style.setProperty("--spot-y", `${event.clientY - rect.top}px`);
      }}
      className={cn("spotlight-card group relative overflow-hidden rounded-2xl border border-line bg-surface p-6 transition-colors hover:border-accent/50", className)}
    >
      <div aria-hidden="true" className="spotlight pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
      <div className="relative">{children}</div>
    </div>
  );
}
