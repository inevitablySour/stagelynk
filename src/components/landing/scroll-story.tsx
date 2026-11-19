"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface StoryStep {
  eyebrow: string;
  title: string;
  body: string;
  visual: ReactNode;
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
    "from-accent/40 via-transparent to-brand/40",
  ];

  return (
    <div className="relative grid gap-12 lg:grid-cols-2 lg:gap-20">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 -inset-y-16 hidden overflow-hidden lg:block">
        <div
          className="absolute inset-0 opacity-80"
          style={{
            backgroundImage: "linear-gradient(var(--color-line) 1px, transparent 1px), linear-gradient(90deg, var(--color-line) 1px, transparent 1px)",
            backgroundSize: "56px 56px",
            maskImage: "radial-gradient(ellipse 70% 60% at 70% 50%, #000 20%, transparent 75%)",
            WebkitMaskImage: "radial-gradient(ellipse 70% 60% at 70% 50%, #000 20%, transparent 75%)",
          }}
        />
      </div>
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
            className={cn("flex min-h-[44vh] flex-col justify-center py-10 transition-opacity duration-500 lg:min-h-[70vh]", index === active ? "lg:opacity-100" : "lg:opacity-35")}
          >
            <p className="eyebrow mb-3">{step.eyebrow}</p>
            <h3 className="text-2xl font-bold tracking-tight text-ink sm:text-4xl">{step.title}</h3>
            <p className="mt-4 max-w-md text-base leading-7 text-muted">{step.body}</p>
            <div className="mt-8 lg:hidden">{step.visual}</div>
          </div>
        ))}
      </div>
      <div className="hidden lg:block">
        <div className="sticky top-28 h-[520px]">
          <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 -z-10 h-0 w-0">
            {glows.map((glow, index) => (
              <div key={index} className={cn("absolute h-[820px] w-[820px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-gradient-to-br blur-3xl transition-opacity duration-1000", glow, index === active ? "opacity-100" : "opacity-0")} />
            ))}
          </div>
          {steps.map((step, index) => (
            <div
              key={step.title}
              aria-hidden={index !== active}
              className={cn("absolute inset-0 transition-all duration-700 ease-out", index === active ? "translate-y-0 scale-100 opacity-100" : "pointer-events-none translate-y-6 scale-95 opacity-0")}
            >
              {step.visual}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
