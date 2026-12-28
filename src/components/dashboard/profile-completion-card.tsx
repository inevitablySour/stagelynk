import Link from "next/link";
import { ArrowRight, Check, Circle } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import type { CompletionSummary } from "@/lib/profile-completion";

/** A short checklist with the next best step called out. Hidden once everything is done. */
export function ProfileCompletionCard({ summary, title = "Finish your profile", compact = false }: { summary: CompletionSummary; title?: string; compact?: boolean }) {
  if (!summary.next) return null;
  return (
    <Card className="panel-soft mb-8 overflow-hidden">
      <CardContent className="p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="eyebrow mb-2">{summary.done} of {summary.total} done</p>
            <h2 className="text-xl font-semibold text-ink">{title}</h2>
            <p className="mt-1 text-sm text-muted">Next: <span className="font-medium text-ink">{summary.next.label}</span>. {summary.next.why}</p>
          </div>
          <Button asChild className="shrink-0">
            <Link href={summary.next.href}>{summary.next.label}<ArrowRight className="ml-2 h-4 w-4" /></Link>
          </Button>
        </div>
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-surface-strong" role="progressbar" aria-valuenow={summary.percent} aria-valuemin={0} aria-valuemax={100} aria-label="Profile completion">
          <div className="h-full rounded-full bg-gradient-to-r from-brand to-accent transition-[width] duration-700" style={{ width: `${Math.max(summary.percent, 8)}%` }} />
        </div>
        {!compact && (
          <ul className="mt-5 grid gap-2 sm:grid-cols-2 2xl:grid-cols-3">
            {summary.steps.map((step) => (
              // On phones, finished steps are left out so the list stays short.
              <li key={step.key} className={step.done ? "hidden sm:block" : undefined}>
                <Link href={step.href} className={`flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm transition-colors hover:bg-surface-strong pointer-coarse:py-2.5 ${step.done ? "text-muted" : "font-medium text-ink"}`}>
                  {step.done
                    ? <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-fill text-on-brand"><Check className="h-3 w-3" strokeWidth={3} /></span>
                    : <Circle className="h-5 w-5 shrink-0 text-line-strong" />}
                  <span className={step.done ? "line-through decoration-line-strong" : ""}>{step.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
