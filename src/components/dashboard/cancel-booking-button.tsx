"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { formatMoney } from "@/lib/marketplace-fees";

interface Preview {
  ratio: number; refundAmount: number; creatorEarns: number; unpaid: boolean; currency: string; by: "musician" | "venue"; blocked: string | null;
  reason: "creator_cancelled" | "more_than_14_days" | "between_7_and_14_days" | "under_7_days" | "milestone_work_kept" | "unpaid" | "project_free_window" | "project_share_kept";
  keptShare?: number;
}

function describe(p: Preview): string[] {
  const money = (n: number) => formatMoney(n, p.currency);
  if (p.unpaid) return ["No payment has been taken for this booking. Any hold on the card will be released."];
  const fees = "Payment processing fees can't be refunded.";
  switch (p.reason) {
    case "creator_cancelled": return [`The client is refunded in full: ${money(p.refundAmount)}.`, fees];
    case "more_than_14_days": return [`More than 14 days before the event, so the client is refunded in full: ${money(p.refundAmount)}.`, fees];
    case "between_7_and_14_days": return [`Between 7 and 14 days before the event, so the client is refunded 50%: ${money(p.refundAmount)}.`, `The creative still earns ${money(p.creatorEarns)}.`, fees];
    case "under_7_days": return ["Less than 7 days before the event, so no refund is due.", `The creative still earns ${money(p.creatorEarns)}.`];
    case "project_free_window": return [`This project was accepted less than 48 hours ago and work hasn't started, so you're refunded in full: ${money(p.refundAmount)}.`, fees];
    case "project_share_kept": return [`The creative has had part of the project's time, so they keep ${Math.round((p.keptShare ?? 0) * 100)}% of the payment.`, p.refundAmount > 0 ? `You're refunded ${money(p.refundAmount)}.` : "No refund is due.", `The creative earns ${money(p.creatorEarns)}.`, ...(p.refundAmount > 0 ? [fees] : [])];
    case "milestone_work_kept": return ["Milestones that were already approved and paid are not refunded. Nothing further will be charged."];
    default: return [];
  }
}

/** Cancel with a confirmation that spells out the refund first. */
export function CancelBookingButton({ bookingId, label = "Cancel booking", onCancelled }: { bookingId: string; label?: string; onCancelled?: () => void }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [loading, setLoading] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [why, setWhy] = useState<"unavailable" | "client_issue">("unavailable");
  const [note, setNote] = useState("");

  async function openDialog() {
    setOpen(true); setPreview(null); setError(null); setLoading(true); setWhy("unavailable"); setNote("");
    try {
      const json = await (await fetch(`/api/bookings/${bookingId}/cancel-preview`)).json();
      if (json.success) setPreview(json.data); else setError(json.message ?? "Couldn't load the cancellation details.");
    } catch { setError("Couldn't load the cancellation details."); } finally { setLoading(false); }
  }

  async function confirm() {
    setWorking(true); setError(null);
    try {
      const json = await (await fetch(`/api/bookings/${bookingId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "cancel", ...(asksWhy ? { cancelReason: why, ...(why === "client_issue" ? { cancelNote: note.trim() } : {}) } : {}) }) })).json();
      if (!json.success) { setError(json.message ?? "Couldn't cancel this booking."); return; }
      setOpen(false); onCancelled?.(); router.refresh();
    } catch { setError("Couldn't cancel this booking. Nothing has been changed."); } finally { setWorking(false); }
  }

  // A creative cancelling a paid booking says why.
  const asksWhy = Boolean(preview && preview.by === "musician" && !preview.unpaid && !preview.blocked);
  const clientIssue = asksWhy && why === "client_issue";
  const noteTooShort = clientIssue && note.trim().length < 10;

  return (
    <>
      <Button size="sm" variant="outline" onClick={openDialog}>{label}</Button>
      <Dialog open={open} onOpenChange={(next) => !working && setOpen(next)}>
        <DialogContent className="max-w-md p-6">
          <DialogTitle className="text-lg font-semibold text-ink">Cancel this booking?</DialogTitle>
          <DialogDescription asChild>
            <div className="mt-3 space-y-2 text-sm text-muted">
              {loading && <p className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" />Checking what happens to the payment…</p>}
              {asksWhy && (
                <fieldset className="space-y-2 pb-1 text-ink">
                  <legend className="mb-1 font-medium">Why are you cancelling?</legend>
                  <label className="flex items-start gap-2"><input type="radio" name="why" checked={why === "unavailable"} onChange={() => setWhy("unavailable")} className="mt-1" /><span>I can&apos;t do this booking <span className="block text-xs text-muted">The client is refunded in full.</span></span></label>
                  <label className="flex items-start gap-2"><input type="radio" name="why" checked={why === "client_issue"} onChange={() => setWhy("client_issue")} className="mt-1" /><span>There&apos;s a problem with the client <span className="block text-xs text-muted">The payment is held and our team reviews it before anything is refunded or paid out.</span></span></label>
                  {clientIssue && <textarea aria-label="What went wrong" rows={3} maxLength={3000} placeholder="Tell us what happened (at least 10 characters)" className="w-full rounded-lg border border-field bg-surface px-3 py-2 text-sm text-ink" value={note} onChange={(e) => setNote(e.target.value)} />}
                </fieldset>
              )}
              {preview && !preview.blocked && !clientIssue && describe(preview).map((line) => <p key={line}>{line}</p>)}
              {clientIssue && <p>The booking stays open and the payment is held while we review it. The client is told and can respond. Nobody is refunded or paid until we decide.</p>}
              {preview?.blocked && <p className="text-red-600">{preview.blocked}</p>}
              {error && <p role="alert" className="text-red-600">{error}</p>}
              {preview && !preview.blocked && !clientIssue && <p className="pt-1 font-medium text-ink">This can&apos;t be undone.</p>}
            </div>
          </DialogDescription>
          <div className="mt-6 flex justify-end gap-2">
            <Button variant="ghost" size="sm" disabled={working} onClick={() => setOpen(false)}>Keep booking</Button>
            <Button size="sm" disabled={working || loading || !preview || Boolean(preview.blocked) || noteTooShort} onClick={confirm}>
              {working ? <><Loader2 className="mr-1.5 h-4 w-4 animate-spin" />{clientIssue ? "Sending…" : "Cancelling…"}</> : clientIssue ? "Hold payment and request review" : "Cancel booking"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
