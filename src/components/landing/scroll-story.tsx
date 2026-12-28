"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface StoryStep {
  /** Short label above the title, e.g. "Discover". */
  eyebrow?: string;
  title: string;
  body: string;
  visual: ReactNode;
  link?: { href: string; label: string };
}

/**
 * A pinned visual that changes as each paragraph scrolls past, in the style of a
 * product tour. On small screens each step shows its own visual inline instead.
 */
export function ScrollStory({ steps }: { steps: StoryStep[] }) {
  const [active, setActive] = useState(0);
  const refs = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) setActive(Number((entry.target as HTMLElement).dataset.index));
      }
    }, { rootMargin: "-45% 0px -45% 0px" });
    refs.current.forEach((node) => node && observer.observe(node));
    return () => observer.disconnect();
  }, []);

  const glows = [
    "from-brand/45 via-transparent to-accent/25",
    "from-accent/45 via-transparent to-brand/25",
    "from-brand/40 via-transparent to-accent/35",
  ];

  return (
    <div className="relative grid gap-12 lg:grid-cols-2 lg:gap-20">
      <div className="relative">
        <div className="absolute left-[-28px] top-0 hidden h-full lg:block">
          <div className="sticky top-1/2 flex -translate-y-1/2 flex-col gap-2">
            {steps.map((step, index) => (
              <span key={step.title} className={cn("block w-1 rounded-full transition-all duration-500", index === active ? "h-8 bg-accent" : "h-3 bg-line")} />
            ))}
          </div>
        </div>
        {steps.map((step, index) => (
          <div
            key={step.title}
            data-index={index}
            ref={(node) => { refs.current[index] = node; }}
            className="flex flex-col justify-center py-10 lg:min-h-[50vh]"
          >
            {step.eyebrow && <p className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-brand">{step.eyebrow}</p>}
            <h3 className={cn("font-display text-2xl font-bold tracking-tight transition-colors duration-500 sm:text-4xl", index === active ? "text-ink" : "text-ink lg:text-muted")}>{step.title}</h3>
            <p className="mt-4 max-w-md text-base leading-7 text-muted">{step.body}</p>
            {step.link && <Link href={step.link.href} className="mt-5 inline-flex items-center gap-1.5 font-semibold text-brand hover:underline">{step.link.label} <ArrowRight className="h-4 w-4" /></Link>}
            <div className="mt-8 lg:hidden">{step.visual}</div>
          </div>
        ))}
      </div>
      <div className="hidden lg:block">
        <div className="sticky top-28 grid">
          <div aria-hidden className="pointer-events-none relative -z-10 col-start-1 row-start-1 self-center justify-self-center">
            {steps.map((step, index) => (
              <div key={step.title} className={cn("absolute h-[820px] w-[820px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-gradient-to-br blur-3xl transition-opacity duration-1000", glows[index % glows.length], index === active ? "opacity-100" : "opacity-0")} />
            ))}
          </div>
          {steps.map((step, index) => (
            <div
              key={step.title}
              aria-hidden={index !== active}
              className={cn("col-start-1 row-start-1 self-center transition-all duration-700 ease-out motion-reduce:transition-opacity", index === active ? "translate-y-0 scale-100 opacity-100" : "pointer-events-none translate-y-6 scale-95 opacity-0")}
            >
              {step.visual}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
