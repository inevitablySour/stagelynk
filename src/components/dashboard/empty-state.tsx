import Link from "next/link";
import type { ElementType, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** What to show when a list is empty: what will appear here, and the one thing to do next. */
export function EmptyState({
  icon: Icon, title, children, action, className,
}: {
  icon?: ElementType;
  title: string;
  children?: ReactNode;
  action?: { href: string; label: string };
  className?: string;
}) {
  return (
    <div className={cn("rounded-xl border border-dashed border-line px-5 py-8 text-center", className)}>
      {Icon && <Icon className="mx-auto mb-3 h-6 w-6 text-muted" aria-hidden />}
      <p className="font-medium text-ink">{title}</p>
      {children && <p className="mx-auto mt-1 max-w-md text-sm text-muted">{children}</p>}
      {action && (
        <Button asChild variant="outline" size="sm" className="mt-4">
          <Link href={action.href}>{action.label}</Link>
        </Button>
      )}
    </div>
  );
}
