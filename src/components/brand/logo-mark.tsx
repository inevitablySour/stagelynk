import { cn } from "@/lib/utils";

/**
 * Interim IndieCentral mark: a centre point inside an open ring. One place at
 * the middle, with a gap that lets people in. Discipline-neutral on purpose;
 * replace when the final logo lands. Inherits colour from `currentColor`.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={cn("h-5 w-5", className)}>
      <circle cx="12" cy="12" r="7.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeDasharray="36.5 10.6" transform="rotate(-20 12 12)" />
      <circle cx="12" cy="12" r="2.9" fill="currentColor" />
    </svg>
  );
}
