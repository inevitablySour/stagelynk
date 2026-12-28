"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, CircleCheck, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/marketplace-fees";
import { LateControls } from "@/components/dashboard/late-controls";
import { getStripeClient } from "@/lib/stripe-client";
import type { BookingPaymentPlan } from "@/lib/booking-payment-plan";

const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

/** Shows how a booking is being paid and, for milestone bookings, lets the artist submit and the client approve. */
export function BookingPaymentPanel({ bookingId, fee, currency, plan, viewerRole, active, paymentStatus }: {
  bookingId: string; fee: number; currency: string; plan: BookingPaymentPlan; viewerRole: "musician" | "venue"; active: boolean;
  /** The booking's payment state; the deposit line only says "paid" once it really is. */
  paymentStatus?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (plan.paymentStructure === "full_sum") return null;

  async function act(milestoneId: string, action: "submit" | "approve" | "fund") {
    setBusy(milestoneId); setError(null);
    const send = async (extra: Record<string, unknown> = {}) => (await fetch(`/api/bookings/${bookingId}/milestones/${milestoneId}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, ...extra }),
    })).json();
    try {
      let json = await send();
      if (!json.success && json.requiresAuthentication) {
        // The client's bank approves the payment (3D Secure) before the milestone counts as funded.
        const stripe = await getStripeClient();
        const result = await stripe!.confirmCardPayment(json.clientSecret);
        if (result.error || result.paymentIntent?.status !== "succeeded") { setError(result.error?.message ?? "Your bank didn't approve the payment. Please try again."); return; }
        json = await send({ paymentIntentId: result.paymentIntent.id });
      }
      if (!json.success) { setError(json.message ?? "That didn't go through."); return; }
      router.refresh();
    } catch { setError("That didn't go through. Try again."); } finally { setBusy(null); }
  }

  return (
    <div className="mt-3 rounded-lg border border-line bg-surface-strong/40 p-3 text-sm" onClick={(e) => e.stopPropagation()}>
      {plan.paymentStructure === "deposit_balance" ? (
        <div className="space-y-1">
          <p className="font-medium text-ink">Deposit + balance</p>
          {paymentStatus === "paid" || paymentStatus === "partially_refunded" || paymentStatus === "refunded" ? (
            <p className="flex items-center gap-1.5 text-muted"><CircleCheck className="h-4 w-4 text-emerald-700" />Deposit {formatMoney(plan.depositAmount, currency)} paid</p>
          ) : (
            <p className="flex items-center gap-1.5 text-muted"><CalendarClock className="h-4 w-4" />Deposit {formatMoney(plan.depositAmount, currency)} is charged when the creative accepts</p>
          )}
          {plan.balanceChargedAt ? (
            <p className="flex items-center gap-1.5 text-muted"><CircleCheck className="h-4 w-4 text-emerald-700" />Balance {formatMoney(Math.round((fee - plan.depositAmount) * 100) / 100, currency)} paid {dateFormat.format(new Date(plan.balanceChargedAt))}</p>
          ) : plan.balanceFailedAt ? (
            <p className="flex items-center gap-1.5 text-amber-700"><TriangleAlert className="h-4 w-4" />Balance payment failed. We&apos;re retrying automatically{viewerRole === "venue" ? "; please check your saved card" : ""}.</p>
          ) : (
            <p className="flex items-center gap-1.5 text-muted"><CalendarClock className="h-4 w-4" />Balance {formatMoney(Math.round((fee - plan.depositAmount) * 100) / 100, currency)} is charged{plan.balanceDueAt ? ` around ${dateFormat.format(new Date(plan.balanceDueAt))}` : " about 48 hours before the event"}</p>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          <p className="font-medium text-ink">Milestones</p>
          <p className="text-xs text-muted">{viewerRole === "venue" ? "Each milestone is paid up front and held safely. It's released to the creative when you approve their work." : "Each milestone is paid up front by the client and held safely. Start work once it shows as funded."}</p>
          {plan.milestones.map((m, index) => {
            const earlierDone = plan.milestones.slice(0, index).every((x) => x.status === "approved" || x.status === "paid");
            const canFund = m.status === "pending" && earlierDone;
            const label = m.status === "pending" ? (earlierDone ? "needs funding" : "not yet open") : m.status === "submitted" ? "awaiting approval" : m.status === "approved" ? "approved" : m.status;
            return (
              <div key={m.id} className="space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>{m.label} <span className="text-muted">· {formatMoney(m.amount, currency)}{m.dueDate && ` · due ${dateFormat.format(new Date(m.dueDate))}`}</span></span>
                  <span className="flex items-center gap-2">
                    <Badge variant={m.status === "paid" ? "success" : m.status === "submitted" || canFund ? "warning" : "secondary"}>{label}</Badge>
                    {active && viewerRole === "venue" && canFund && <Button size="sm" disabled={busy === m.id} onClick={() => act(m.id, "fund")}>{busy === m.id ? "Paying…" : `Fund ${formatMoney(m.amount, currency)}`}</Button>}
                    {active && viewerRole === "musician" && m.status === "funded" && <Button size="sm" variant="outline" disabled={busy === m.id} onClick={() => act(m.id, "submit")}>Submit for approval</Button>}
                    {active && viewerRole === "venue" && m.status === "submitted" && <Button size="sm" disabled={busy === m.id} onClick={() => act(m.id, "approve")}>{busy === m.id ? "Approving…" : "Approve"}</Button>}
                  </span>
                </div>
                {canFund && m.fundingDueAt && <p className="text-xs text-muted">{viewerRole === "venue" ? `Fund by ${dateFormat.format(new Date(m.fundingDueAt))} or the booking ends.` : "Waiting for the client to fund this milestone."}</p>}
                {m.status === "approved" && m.payoutReleaseAt && viewerRole === "musician" && <p className="text-xs text-muted">Payout expected {dateFormat.format(new Date(m.payoutReleaseAt))}.</p>}
                {m.lateFeePercent > 0 && <p className="text-xs text-amber-700">Delivered {m.lateDays} {m.lateDays === 1 ? "day" : "days"} late: {Math.round(m.lateFeePercent * 100)}% late fee returned to the client.</p>}
                {active && m.late && (m.status === "funded" || m.status === "submitted") && <LateControls bookingId={bookingId} milestoneId={m.id} late={m.late} role={viewerRole} />}
              </div>
            );
          })}
          {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
        </div>
      )}
    </div>
  );
}
