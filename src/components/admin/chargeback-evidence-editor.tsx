"use client";

import { useState } from "react";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

type Fields = Record<string, string>;
const LABELS: Record<string, [string, string]> = {
  product_description: ["What was bought", "Shown to the bank as the description of the service."],
  service_date: ["Service date", "The day the work was delivered or the event took place."],
  customer_name: ["Customer name", ""],
  customer_email_address: ["Customer email", ""],
  cancellation_policy_disclosure: ["Cancellation policy the client agreed to", ""],
  refund_policy_disclosure: ["Refund policy the client agreed to", ""],
  refund_refusal_explanation: ["Why a refund is not owed", "Edit the bracketed note before sending."],
  access_activity_log: ["Account and payment authentication", "3D Secure results and account history."],
  uncategorized_text: ["Timeline of the booking", "Everything that happened, with dates."],
};

export function ChargebackEvidenceEditor({ bookingId, disputeId }: { bookingId: string; disputeId: string }) {
  const [ask, askDialog] = useConfirm();
  const router = useRouter();
  const [fields, setFields] = useState<Fields | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setError(null);
    const json = await (await fetch(`/api/admin/chargebacks/${bookingId}`)).json().catch(() => null);
    if (!json?.success) { setError(json?.message ?? "Could not load the evidence."); return; }
    setFields(json.data.draft);
  }
  async function send(submit: boolean) {
    if (submit && !(await ask({ title: "Submit this evidence to the bank?", body: "Stripe sends it to the card issuer, who decides the chargeback. You can't edit or add to it afterwards.", confirmLabel: "Submit evidence", irreversible: true }))) return;
    setBusy(true); setError(null); setMessage(null);
    const json = await (await fetch(`/api/admin/chargebacks/${bookingId}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ disputeId, submit, fields }) })).json().catch(() => null);
    setBusy(false);
    if (!json?.success) { setError(json?.message ?? "That didn't work."); return; }
    setMessage(submit ? "Evidence submitted to the bank." : "Draft saved at Stripe.");
    if (submit) router.refresh();
  }

  if (!fields) return <div><Button size="sm" variant="outline" onClick={load}>Prepare evidence</Button>{error && <p role="alert" className="mt-2 text-xs text-red-700">{error}</p>}</div>;
  return (
    <div className="mt-3 space-y-4 border-t border-line pt-4">
      {askDialog}
      <p className="text-sm text-muted">Drafted from our records. Read every box, correct anything that is wrong, then save a draft or submit.</p>
      {Object.keys(LABELS).map((key) => (
        <div key={key}>
          <label htmlFor={`${disputeId}-${key}`} className="block text-sm font-medium">{LABELS[key][0]}</label>
          {LABELS[key][1] && <p className="text-xs text-muted">{LABELS[key][1]}</p>}
          <textarea id={`${disputeId}-${key}`} rows={key === "customer_name" || key === "customer_email_address" || key === "service_date" ? 1 : 6} value={fields[key] ?? ""} onChange={(e) => setFields({ ...fields, [key]: e.target.value })} className="mt-1 w-full rounded-lg border border-field bg-surface px-3 py-2 text-sm" />
        </div>
      ))}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {message && <p role="status" className="text-sm text-emerald-700">{message}</p>}
      <div className="flex gap-2">
        <Button size="sm" variant="outline" disabled={busy} onClick={() => send(false)}>Save draft</Button>
        <Button size="sm" disabled={busy} onClick={() => send(true)}>Submit to the bank</Button>
      </div>
    </div>
  );
}
