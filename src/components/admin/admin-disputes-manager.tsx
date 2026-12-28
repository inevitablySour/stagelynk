"use client";

import { useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, ConfirmRow } from "@/components/ui/confirm-dialog";
import { formatMoney } from "@/lib/marketplace-fees";
import { formatDate } from "@/lib/utils";
import { EmptyState } from "@/components/dashboard/empty-state";
import { CircleCheck } from "lucide-react";

type Resolution = "resolved_refund_full" | "resolved_refund_partial" | "resolved_no_refund";

const KIND_LABEL: Record<string, string> = { no_show: "no-show", quality: "quality", cancellation: "cancellation", payment: "payment", other: "other" };
const human = (value: string) => KIND_LABEL[value] ?? value.replace(/_/g, " ");
const round2 = (n: number) => Math.round(n * 100) / 100;

interface AdminDispute {
  id: string;
  kind: string;
  timing: string;
  status: string;
  initiatedBy: "musician" | "venue";
  reason: string;
  requestedRefundAmount: number | null;
  createdAt: string;
  booking: {
    id: string;
    title: string;
    eventDate: string;
    totalChargeAmount: number;
    payoutStatus: string;
    /** Totals across every paid charge on the booking. */
    paid: { charged: number; refunded: number; refundableBase: number; artistPayout: number };
    currency: string;
    musician: { stageName: string };
    venue: { venueName: string };
  };
}

export function AdminDisputesManager() {
  const [disputes, setDisputes] = useState<AdminDispute[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorById, setErrorById] = useState<Record<string, string>>({});
  const [pending, setPending] = useState<{ dispute: AdminDispute; resolution: Resolution } | null>(null);
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [refundById, setRefundById] = useState<Record<string, string>>({});

  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    fetch("/api/admin/disputes")
      .then((res) => res.json())
      .then((json) => { if (json.success) setDisputes(json.data); else setLoadError(true); })
      .catch(() => setLoadError(true));
  }, []);

  const setError = (id: string, message: string | null) =>
    setErrorById((prev) => { const next = { ...prev }; if (message) next[id] = message; else delete next[id]; return next; });

  /** Validates the card's inputs, then opens the confirmation with the real amounts. */
  const ask = (dispute: AdminDispute, resolution: Resolution) => {
    if ((notesById[dispute.id] ?? "").trim().length < 5) return setError(dispute.id, "Add resolution notes (5+ characters) first. Both parties see them.");
    if (resolution === "resolved_refund_full" && round2(dispute.booking.paid.charged - dispute.booking.paid.refunded) <= 0) return setError(dispute.id, "No payment was recorded for this booking, so there is nothing to refund.");
    if (resolution === "resolved_refund_partial") {
      const amount = Number(refundById[dispute.id] ?? 0);
      const left = round2(dispute.booking.paid.charged - dispute.booking.paid.refunded);
      if (left <= 0) return setError(dispute.id, "No payment was recorded for this booking, so there is nothing to refund.");
      if (!amount || amount <= 0) return setError(dispute.id, "Enter the amount to refund.");
      if (amount >= left) return setError(dispute.id, `A partial refund must be less than ${formatMoney(left, dispute.booking.currency)}. Use Full refund for the whole amount.`);
    }
    setError(dispute.id, null);
    setPending({ dispute, resolution });
  };

  const resolve = async (dispute: AdminDispute, resolution: Resolution): Promise<string | null> => {
    const resolutionNotes = (notesById[dispute.id] ?? "").trim();
    const refundAmount = resolution === "resolved_refund_partial" ? Number(refundById[dispute.id] ?? 0) : undefined;
    setBusyId(dispute.id);
    try {
      const res = await fetch(`/api/bookings/${dispute.booking.id}/disputes/${dispute.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "resolve", resolution, refundAmount, resolutionNotes }),
      });
      const json = await res.json();
      if (!json.success) return json.message ?? "The dispute couldn't be resolved. Nothing was refunded.";
      setDisputes((prev) => (prev ?? []).filter((d) => d.id !== dispute.id));
      return null;
    } finally {
      setBusyId(null);
    }
  };

  if (loadError) return <p role="alert" className="py-10 text-center text-sm text-red-600">Disputes couldn&apos;t be loaded. Refresh the page to try again.</p>;
  if (disputes === null) return <p className="text-sm text-muted">Loading…</p>;
  if (disputes.length === 0) return <EmptyState icon={CircleCheck} title="No open disputes">When a client or creative reports a problem with a booking, it appears here for a decision.</EmptyState>;

  return (
    <div className="space-y-4">
      {disputes.map((dispute) => (
        <Card key={dispute.id}>
          <CardContent className="p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-semibold text-ink">{dispute.booking.title}</p>
                <p className="text-xs text-muted">
                  {dispute.booking.musician.stageName} · {dispute.booking.venue.venueName} · {formatDate(dispute.booking.eventDate)}
                </p>
              </div>
              <p className="text-sm font-medium text-ink">
                {formatMoney(dispute.booking.totalChargeAmount, dispute.booking.currency)}
              </p>
            </div>
            <p className="text-sm text-muted">
              <span className="font-medium">{dispute.initiatedBy === "musician" ? dispute.booking.musician.stageName : dispute.booking.venue.venueName}</span>{" "}
              filed a {human(dispute.kind)} dispute ({human(dispute.timing)}), status: {human(dispute.status)}
            </p>
            <p className="text-sm text-ink">{dispute.reason}</p>
            {dispute.requestedRefundAmount != null && (
              <p className="text-xs text-muted">Requested refund: {formatMoney(dispute.requestedRefundAmount, dispute.booking.currency)}</p>
            )}
            <textarea aria-label="Resolution notes (sent to both parties)"
              className="min-h-16 w-full rounded-lg border border-field bg-sand-50 px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wine-500"
              placeholder="Resolution notes (sent to both parties)"
              value={notesById[dispute.id] ?? ""}
              onChange={(e) => setNotesById((prev) => ({ ...prev, [dispute.id]: e.target.value }))}
            />
            <div className="flex flex-wrap items-center gap-2">
              <input aria-label="Partial refund amount"
                type="number"
                placeholder="Partial refund amount"
                className="w-40 rounded-lg border border-field bg-sand-50 px-3 py-2 text-sm"
                value={refundById[dispute.id] ?? ""}
                onChange={(e) => setRefundById((prev) => ({ ...prev, [dispute.id]: e.target.value }))}
              />
              <Button size="sm" onClick={() => ask(dispute, "resolved_refund_partial")} disabled={busyId === dispute.id}>
                Partial refund…
              </Button>
              <Button size="sm" variant="outline" onClick={() => ask(dispute, "resolved_refund_full")} disabled={busyId === dispute.id}>
                Full refund…
              </Button>
              <Button size="sm" variant="outline" className="sm:ml-auto" onClick={() => ask(dispute, "resolved_no_refund")} disabled={busyId === dispute.id}>
                No refund…
              </Button>
            </div>
            {errorById[dispute.id] && <p role="alert" className="text-sm text-red-600">{errorById[dispute.id]}</p>}
          </CardContent>
        </Card>
      ))}
      {pending && <ResolveDialog key={`${pending.dispute.id}-${pending.resolution}`} pending={pending} refund={Number(refundById[pending.dispute.id] ?? 0)} onClose={() => setPending(null)} onConfirm={() => resolve(pending.dispute, pending.resolution)} />}
    </div>
  );
}

/** Spells out who gets what before a dispute is closed. Mirrors the API: a full refund cancels the payout; a partial refund shrinks it in proportion. */
function ResolveDialog({ pending, refund, onClose, onConfirm }: { pending: { dispute: AdminDispute; resolution: Resolution }; refund: number; onClose: () => void; onConfirm: () => Promise<string | null> }) {
  const { dispute, resolution } = pending;
  const b = dispute.booking;
  const money = (n: number) => formatMoney(n, b.currency);
  const left = round2(b.paid.charged - b.paid.refunded);
  const base = b.paid.refundableBase;
  const payoutAfter = (refunded: number) => round2(b.paid.artistPayout * Math.max(0, 1 - Math.min(1, refunded / (base || 1))));
  const payoutDone = b.payoutStatus === "paid";
  const client = b.venue.venueName;
  const creative = b.musician.stageName;

  const outcome = resolution === "resolved_refund_full"
    ? { title: "Refund the client in full?", refund: left, payout: 0, label: `Refund ${money(left)}`, destructive: true }
    : resolution === "resolved_refund_partial"
      ? { title: `Refund ${money(refund)} to the client?`, refund, payout: payoutAfter(b.paid.refunded + refund), label: `Refund ${money(refund)}`, destructive: false }
      : { title: "Close with no refund?", refund: 0, payout: payoutAfter(b.paid.refunded), label: "Close with no refund", destructive: true };

  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => { if (!open) onClose(); }}
      title={outcome.title}
      confirmLabel={outcome.label}
      workingLabel="Resolving…"
      destructive={outcome.destructive}
      irreversible
      onConfirm={onConfirm}
    >
      <p>{b.title} · {creative} and {client}</p>
      <div className="space-y-1.5 rounded-lg border border-line p-3">
        <ConfirmRow label={`${client} gets back`} value={money(outcome.refund)} />
        <ConfirmRow label={`${creative} is paid`} value={payoutDone ? "Already paid out" : outcome.payout > 0 ? `${money(outcome.payout)}, on the usual schedule` : "Nothing (payout cancelled)"} />
      </div>
      {resolution === "resolved_no_refund" && <p>The client keeps nothing back and the payout is released as normal.</p>}
      {payoutDone && outcome.refund > 0 && <p className="text-ink">The creative has already been paid, so this refund comes from the platform balance.</p>}
      <p>Both parties get your resolution notes by email.</p>
    </ConfirmDialog>
  );
}
