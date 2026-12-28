import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { AdminShell } from "@/components/admin/admin-shell";
import { StrikeActions } from "@/components/admin/strike-actions";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/dashboard/empty-state";
import { CircleCheck } from "lucide-react";

export const metadata = { title: "Strikes · Admin" };

export default async function AdminStrikesPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (session.user.role !== "admin") redirect("/");
  const now = new Date();
  const creatives = await prisma.musicianProfile.findMany({
    where: { OR: [{ strikePausedAt: { not: null } }, { strikes: { some: { removedAt: null, expiresAt: { gt: now } } } }] },
    select: { id: true, stageName: true, strikePausedAt: true, user: { select: { email: true } }, strikes: { where: { removedAt: null, expiresAt: { gt: now } }, orderBy: { createdAt: "desc" } } },
  });
  return (
    <AdminShell title="Creative strikes" description="Creatives with active strikes. Three active strikes pause new bookings until you review the account.">
      {creatives.length === 0 ? (
        <EmptyState icon={CircleCheck} title="No active strikes">Creatives who miss a final delivery date get a strike and appear here.</EmptyState>
      ) : (
        <div className="space-y-4">
          {creatives.map((c) => (
            <div key={c.id} className="rounded-2xl border border-line bg-surface p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <Link href={`/artists/${c.id}`} className="font-medium text-brand hover:underline">{c.stageName}</Link>
                  <p className="text-xs text-muted">{c.user.email}</p>
                </div>
                <div className="flex items-center gap-2">
                  {c.strikePausedAt ? <Badge variant="warning">Paused</Badge> : <Badge variant="secondary">{c.strikes.length} active</Badge>}
                  {c.strikePausedAt && <StrikeActions musicianId={c.id} />}
                </div>
              </div>
              <ul className="mt-3 space-y-2 text-sm">
                {c.strikes.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2">
                    <span>{s.reason} <span className="text-muted">· {s.createdAt.toLocaleDateString("en-GB")} · expires {s.expiresAt.toLocaleDateString("en-GB")}</span></span>
                    <StrikeActions strikeId={s.id} />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </AdminShell>
  );
}
