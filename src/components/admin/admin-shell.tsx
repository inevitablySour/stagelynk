"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import { ArrowLeft, CreditCard, Flag, Handshake, LogOut, Package, Scale, ShieldCheck } from "lucide-react";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { APP_NAME } from "@/config";
import { cn } from "@/lib/utils";

// Most urgent first: money that's frozen or contested, then account actions, then catalogue upkeep.
const NAV = [
  { href: "/admin/disputes", label: "Disputes", icon: Scale, count: "disputes" },
  { href: "/admin/chargebacks", label: "Chargebacks", icon: CreditCard, count: "chargebacks" },
  { href: "/admin/strikes", label: "Creative strikes", icon: Flag },
  { href: "/admin/p2p-risk", label: "Collaboration payments", icon: Handshake },
  { href: "/admin/equipment", label: "Equipment catalogue", icon: Package },
] as const;

type Counts = { disputes: number; chargebacks: number };

export function AdminShell({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const [counts, setCounts] = useState<Counts | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/counts", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => { if (!cancelled && json?.success) setCounts(json.data); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [pathname]);

  return (
    <div className="min-h-screen bg-page">
      <header className="sticky top-0 z-40 border-b border-line bg-surface/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 pt-3 sm:px-6 lg:px-8">
          <Link href="/admin/disputes" className="flex items-center gap-2 text-sm font-semibold text-ink">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-fill text-on-brand"><ShieldCheck className="h-4 w-4" aria-hidden /></span>
            {APP_NAME} <span className="font-normal text-muted">Admin</span>
          </Link>
          <div className="flex items-center gap-1">
            <Link href="/" className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm pointer-coarse:py-2.5 text-muted hover:bg-surface-strong hover:text-ink">
              <ArrowLeft className="h-4 w-4" aria-hidden /> <span className="hidden sm:inline">Back to site</span><span className="sm:hidden">Site</span>
            </Link>
            <ThemeToggle />
            <button type="button" onClick={() => signOut({ callbackUrl: "/" })} className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm pointer-coarse:py-2.5 text-muted hover:bg-surface-strong hover:text-ink">
              <LogOut className="h-4 w-4" aria-hidden /> <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
        <nav aria-label="Admin" className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 pt-2 sm:px-6 lg:px-8">
          {NAV.map((item) => {
            const active = pathname.startsWith(item.href);
            const n = "count" in item && counts ? counts[item.count] : 0;
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex shrink-0 items-center gap-2 border-b-2 px-3 pb-3 pt-1 text-sm font-medium transition-colors",
                  active ? "border-brand text-brand" : "border-transparent text-muted hover:text-ink"
                )}
              >
                <Icon className="h-4 w-4" aria-hidden /> {item.label}
                {n > 0 && (
                  <span className="rounded-full bg-brand-fill px-1.5 py-0.5 text-xs font-semibold tabular-nums text-on-brand">
                    {n}<span className="sr-only"> need action</span>
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-ink">{title}</h1>
          <p className="mt-1 max-w-2xl text-muted">{description}</p>
        </div>
        {children}
      </main>
    </div>
  );
}
