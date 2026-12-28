import { cn } from "@/lib/utils";

/**
 * Soft, slowly drifting colour blotches behind a section. Colours come from the
 * --glow-* variables, so light and dark each get their own palette: light mode
 * multiplies a rosé and apricot into the cream, dark mode lets accent and wine glow
 * on the charcoal. Place inside a `relative isolate overflow-hidden` parent.
 */
export function AmbientGlow({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cn("ambient-glow", className)}>
      <span className="ambient-blot ambient-blot-1" />
      <span className="ambient-blot ambient-blot-2" />
      <span className="ambient-blot ambient-blot-3" />
    </div>
  );
}
