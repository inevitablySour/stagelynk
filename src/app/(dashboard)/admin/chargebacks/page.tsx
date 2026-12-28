import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { AdminShell } from "@/components/admin/admin-shell";
import { ChargebackEvidenceEditor } from "@/components/admin/chargeback-evidence-editor";
import { Badge } from "@/components/ui/badge";
import { formatMoney } from "@/lib/marketplace-fees";
import { disputesForBooking, summarizeDispute } from "@/lib/chargeback-evidence";
import { EmptyState } from "@/components/dashboard/empty-state";
import { CircleCheck } from "lucide-react";

export const metadata = { title: "Chargebacks · Admin" };

export default async function AdminChargebacksPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (session.user.role !== "admin") redirect("/");
  const bookings = await prisma.booking.findMany({
    where: { chargebackAt: { not: null } }, orderBy: { chargebackAt: "asc" },
    select: { id: true, title: true, currency: true, chargebackAt: true, musician: { select: { stageName: true } }, venue: { select: { venueName: true } } },
  });
  const rows = await Promise.all(bookings.map(async (b) => ({ ...b, disputes: (await disputesForBooking(b.id).catch(() => [])).map(summarizeDispute) })));
  return (
    <AdminShell title="Chargebacks" description="Payments a client's bank has questioned. Payouts for these bookings are frozen. Send evidence before the deadline.">
      {rows.length === 0 ? (
        <EmptyState icon={CircleCheck} title="No chargebacks">When a client&apos;s bank questions a payment, it appears here with its evidence deadline.</EmptyState>
      ) : (
        <div className="space-y-4">
          {rows.map((b) => (
            <div key={b.id} className="rounded-2xl border border-line bg-surface p-4">
              <p className="font-medium">{b.title} <span className="text-sm text-muted">· {b.venue.venueName} → {b.musician.stageName}</span></p>
              <p className="text-xs text-muted">Booking {b.id} · chargeback received {b.chargebackAt?.toLocaleDateString("en-GB")}</p>
              {b.disputes.length === 0 && <p className="mt-2 text-sm text-muted">No dispute found at Stripe for this booking.</p>}
              {b.disputes.map((d) => {
                const left = d.dueBy ? Math.ceil((new Date(d.dueBy).getTime() - Date.now()) / 86400000) : null;
                return (
                  <div key={d.id} className="mt-3 rounded-xl border border-line p-3">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-medium tabular-nums">{formatMoney(d.amount, d.currency)}</span>
                      <Badge variant={d.open ? "warning" : "secondary"}>{d.status.replace(/_/g, " ")}</Badge>
                      <span className="text-muted">reason: {d.reason.replace(/_/g, " ")}</span>
                      {d.submitted && <Badge variant="success">evidence sent</Badge>}
                      {d.open && left !== null && <span className={left <= 3 ? "font-medium text-red-700" : "text-muted"}>{d.pastDue ? "deadline passed" : `${left} day${left === 1 ? "" : "s"} left (${new Date(d.dueBy!).toLocaleDateString("en-GB")})`}</span>}
                    </div>
                    {d.open && !d.submitted && !d.pastDue && <div className="mt-3"><ChargebackEvidenceEditor bookingId={b.id} disputeId={d.id} /></div>}
                  </div>
                );
              })}
              <p className="mt-3 text-xs"><Link href={`/admin/disputes`} className="text-brand hover:underline">Platform disputes</Link></p>
            </div>
          ))}
        </div>
      )}
    </AdminShell>
  );
}
