"use client";

import { useState } from "react";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { LateView } from "@/lib/booking-payment-plan";

const fmt = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/** Deadline, extra time and late-fee controls for a project or one milestone. */
export function LateControls({ bookingId, milestoneId, late, role }: { bookingId: string; milestoneId?: string; late: LateView; role: "musician" | "venue" }) {
  const [ask, askDialog] = useConfirm();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [newDate, setNewDate] = useState("");
  const [reason, setReason] = useState("");

  const url = milestoneId ? `/api/bookings/${bookingId}/milestones/${milestoneId}` : `/api/bookings/${bookingId}`;
  async function send(body: Record<string, unknown>) {
    setBusy(true); setError(null);
    try {
      const json = await (await fetch(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json();
      if (!json.success) { setError(json.message ?? "That didn't go through."); return false; }
      router.refresh();
      return true;
    } catch { setError("That didn't go through. Try again."); return false; } finally { setBusy(false); }
  }

  const pending = late.extensions.find((e) => e.status === "pending");
  const lateStage = late.stage === 1 || late.stage === 2 ? late.stage : null;
  const canWaive = role === "venue" && lateStage !== null && !late.waivedStages.includes(lateStage);

  return (
    <div className="mt-1 space-y-1.5 text-xs text-muted">
      {askDialog}
      <p>
        Due {fmt(late.currentDue)}
        {late.extensions.some((e) => e.status === "accepted") && ` (originally ${fmt(late.originalDue)})`}
        {late.stage === 3 ? ". The final date has passed." : lateStage ? `. Late: a late fee applies${late.waivedStages.includes(lateStage) ? ", but the client waived it" : ""}.` : ""}
      </p>
      {pending && role === "venue" && (
        <div className="space-y-1.5 rounded-md border border-line bg-surface p-2">
          <p className="text-ink">Asked for more time until {fmt(pending.newDate)}: &ldquo;{pending.reason}&rdquo;{pending.round === 2 && " (their last request)"}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={busy} onClick={() => send({ action: "decide-extension", extensionId: pending.id, decision: "accept" })}>Accept</Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => send({ action: "decide-extension", extensionId: pending.id, decision: "accept", waiveFee: true })}>Accept and waive late fee</Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => send({ action: "decide-extension", extensionId: pending.id, decision: "decline" })}>Decline</Button>
          </div>
        </div>
      )}
      {pending && role === "musician" && <p className="text-ink">Your request for more time until {fmt(pending.newDate)} is waiting for the client. They have 3 days to answer.</p>}
      {role === "musician" && late.canRequestMore && (asking ? (
        <div className="space-y-1.5 rounded-md border border-line bg-surface p-2">
          <Input type="date" aria-label="New date" value={newDate} onChange={(e) => setNewDate(e.target.value)} />
          <Input placeholder="Why do you need more time?" aria-label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} />
          <p>You can ask twice. The late fee still counts from the original date unless the client waives it, and it doubles if you miss the new date.</p>
          <div className="flex gap-2">
            <Button size="sm" disabled={busy || !newDate || reason.trim().length < 5} onClick={async () => { if (await send({ action: "request-extension", newDate, reason: reason.trim() })) { setAsking(false); setNewDate(""); setReason(""); } }}>Send request</Button>
            <Button size="sm" variant="ghost" onClick={() => setAsking(false)}>Cancel</Button>
          </div>
        </div>
      ) : <Button size="sm" variant="outline" onClick={() => setAsking(true)}>Ask for more time</Button>)}
      {canWaive && lateStage && <Button size="sm" variant="outline" disabled={busy} onClick={async () => { if (await ask({ title: "Waive the late fee?", body: "The creative keeps the full amount for this period instead of you getting the late fee back.", confirmLabel: "Waive late fee", irreversible: true })) send({ action: "waive", stage: lateStage }); }}>Waive late fee</Button>}
      {error && <p role="alert" className="text-red-700">{error}</p>}
    </div>
  );
}
