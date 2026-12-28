"use client";

import { getStripeClient } from "@/lib/stripe-client";
import { CancelBookingButton } from "@/components/dashboard/cancel-booking-button";
import { LateControls } from "@/components/dashboard/late-controls";
import { BookingPaymentPanel } from "@/components/dashboard/booking-payment-panel";
import type { BookingPaymentPlan } from "@/lib/booking-payment-plan";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Calendar, Clock, Search, Users, Handshake } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, ConfirmRow } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { formatMoney, calculateMarketplaceFees } from "@/lib/marketplace-fees";
import { DisputeBanner } from "@/components/dashboard/dispute-banner";
import { PaymentChip } from "@/components/dashboard/payment-chip";
import { BOOKING_STATUS_LABEL } from "@/lib/booking-status";
import type { ProjectState } from "@/lib/project-status";
import type { BookingStatus, PayoutStatus } from "@/types";
import { formatDate } from "@/lib/utils";
import { PaymentsTestNotice } from "@/components/common/payments-test-notice";
import { MessageBookingButton } from "@/components/messages/message-booking-button";

export interface VenueBookingRow {
  id: string;
  artist: string;
  eventType: string;
  eventDate: string;
  startTime: string;
  endTime: string;
  fee: number;
  currency: string;
  status: BookingStatus;
  payoutStatus: PayoutStatus;
  /** When the payout goes out on its own if nobody releases it early. */
  payoutReleaseAt?: string | null;
  source: string;
  paymentStatus?: string;
  audienceSize: number | null;
  negotiationStatus?: string;
  proposedFee?: number | null;
  plan?: BookingPaymentPlan;
  project?: ProjectState;
}

function statusVariant(s: BookingStatus) {
  if (s === "accepted" || s === "completed") return "success" as const;
  if (s === "pending") return "warning" as const;
  return "secondary" as const;
}

export function VenueBookingsManager({ bookings, totalSpent }: { bookings: VenueBookingRow[]; totalSpent: number }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rows, setRows] = useState(bookings);

  const filtered = rows.filter((b) => !query || b.artist.toLowerCase().includes(query.toLowerCase()));


  const [confirming, setConfirming] = useState<{ kind: "release" | "approve" | "accept-counter" | "decline-counter"; booking: VenueBookingRow } | null>(null);

  /** Runs a counter-offer response. Returns an error message for the dialog, or null when it worked. */
  const act = async (id: string, action: "accept-counter" | "decline-counter"): Promise<string | null> => {
    setBusyId(id);
    try {
      const send = async (extra: Record<string, unknown> = {}) => (await fetch(`/api/bookings/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...extra }),
      })).json();
      let json = await send();
      if (!json.success && json.requiresAuthentication) {
        // A higher agreed price needs the client's bank to approve it (3D Secure) before it is charged.
        const stripe = await getStripeClient();
        const result = await stripe!.confirmCardPayment(json.clientSecret);
        if (result.error || result.paymentIntent?.status !== "requires_capture") {
          return result.error?.message ?? "Your bank didn't approve the payment. Nothing was charged. Try again or use another card.";
        }
        json = await send({ paymentIntentId: result.paymentIntent.id });
      }
      if (json.success) {
        setRows((prev) =>
          prev.map((b) =>
            b.id === id
              ? { ...b, status: json.data.status, negotiationStatus: json.data.negotiationStatus, proposedFee: json.data.proposedFee, fee: json.data.fee }
              : b
          )
        );
        router.refresh();
        return null;
      }
      return json.message ?? "That didn't go through, and nothing was charged. Try again.";
    } finally {
      setBusyId(null);
    }
  };

  /** Approves delivered work. Returns an error message for the dialog, or null when it worked. */
  const approveWork = async (id: string): Promise<string | null> => {
    setBusyId(id);
    try {
      const json = await (await fetch(`/api/bookings/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "approve-delivery" }) })).json();
      if (!json.success) return json.message ?? "The work couldn't be approved. Try again.";
      setRows((prev) => prev.map((b) => (b.id === id ? { ...b, status: json.data.status } : b)));
      router.refresh();
      return null;
    } finally {
      setBusyId(null);
    }
  };

  /** Sends the payout before its scheduled date. Returns an error message for the dialog, or null when it worked. */
  const releasePayout = async (id: string): Promise<string | null> => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/bookings/${id}/release-payout`, { method: "POST" });
      const json = await res.json();
      if (!json.success) return json.message ?? "The payout couldn't be released. Nothing was sent.";
      setRows((prev) => prev.map((b) => (b.id === id ? { ...b, payoutStatus: "paid" } : b)));
      router.refresh();
      return null;
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-ink">Bookings</h1>
          <p className="mt-1 text-muted">Track requests, confirmed bookings, and completed work.</p>
        </div>
        <div className="flex items-center gap-2 text-sm">
          <span className="text-muted">Total spent</span>
          <span className="font-bold tabular-nums text-ink">{formatMoney(totalSpent)}</span>
        </div>
      </div>
      <PaymentsTestNotice className="mb-6" />

      <div className="relative mb-6">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        <Input aria-label="Search bookings by creative" className="pl-10" placeholder="Search by creative…" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>

      <Card>
        <CardHeader><CardTitle>All bookings</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {filtered.length === 0 && (
            <p className="text-sm text-muted text-center py-6">
              {rows.length === 0 ? <>No bookings yet. <Link href="/venue/search" className="font-medium text-brand hover:underline">Find a creative</Link> to send your first request.</> : `No bookings match "${query}".`}
            </p>
          )}
          {filtered.map((b) => {
            const fees = calculateMarketplaceFees(b.fee, { currency: b.currency });
            const hasCounter = b.source === "direct_request" && b.negotiationStatus === "counter_pending";
            return (
              <div key={b.id} className="rounded-xl border border-line p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <h3 className="font-semibold text-ink">{b.artist}</h3>
                      <Badge variant={statusVariant(b.status)}>{BOOKING_STATUS_LABEL[b.status]}</Badge>
                      {b.source === "job_application" && <Badge variant="secondary">From an open call</Badge>}
                    </div>
                    <div className="flex flex-wrap gap-3 text-xs text-muted mt-1">
                      <span className="flex items-center gap-1"><Calendar className="h-3 w-3" />{formatDate(b.eventDate)}</span>
                      <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{b.startTime} – {b.endTime}</span>
                      <span>{b.eventType}</span>
                      {b.audienceSize != null && <span className="flex items-center gap-1"><Users className="h-3 w-3" />{b.audienceSize}</span>}
                    </div>
                  </div>
                  <div className="text-right space-y-1">
                    <div className="font-semibold tabular-nums text-ink">{formatMoney(fees.totalChargeAmount, b.currency)} total</div>
                    <p className="text-xs tabular-nums text-muted">{b.artist} {formatMoney(b.fee, b.currency)} + platform fee {formatMoney(fees.platformFeeAmount, b.currency)} + card processing {formatMoney(fees.processorFeeEstimate, b.currency)}</p>
                    <div className="flex justify-end"><PaymentChip booking={b} viewer="client" /></div>
                    <div className="flex flex-wrap gap-2 justify-end mt-1">
                      <MessageBookingButton bookingId={b.id} name={b.artist} messagesPath="/venue/messages" />
                      {(b.status === "pending" || b.status === "accepted") && !hasCounter && b.source !== "job_application" && !b.project?.deliveredAt && (
                        <CancelBookingButton bookingId={b.id} label="Cancel" />
                      )}
                      {b.source === "job_application" && b.status === "pending" && <Button size="sm" variant="outline" asChild><Link href="/venue/jobs">Manage application payment</Link></Button>}
                      {b.status === "completed" && b.payoutStatus === "pending" && (
                        <Button size="sm" variant="outline" onClick={() => setConfirming({ kind: "release", booking: b })} disabled={busyId === b.id}>
                          Release payout now…
                        </Button>
                      )}
                      {b.status === "completed" && b.payoutStatus === "paid" && (
                        <Badge variant="success">Payout sent</Badge>
                      )}
                    </div>
                    {b.status === "completed" && b.payoutStatus === "pending" && (
                      <p className="text-xs text-muted mt-1">
                        {b.payoutReleaseAt
                          ? `${b.artist} is paid automatically on ${formatDay(b.payoutReleaseAt)}. Release it early only if you're happy with the work.`
                          : `${b.artist} is paid automatically once the hold after the event ends. Release it early only if you're happy with the work.`}
                      </p>
                    )}
                  </div>
                </div>
                {b.plan && <BookingPaymentPanel bookingId={b.id} fee={b.fee} currency={b.currency} plan={b.plan} viewerRole="venue" paymentStatus={b.paymentStatus} active={b.status === "accepted" || b.status === "completed"} />}
                {(b.status === "accepted" || b.status === "completed") && (b.paymentStatus === "paid" || b.plan?.paymentStructure === "milestone") && (
                  <DisputeBanner bookingId={b.id} viewerRole="venue" canFile />
                )}
                {b.status === "accepted" && b.project?.timed && b.project.deliveredAt && (
                  <div className="mt-3 space-y-2 rounded-lg border border-wine-200 bg-wine-50 px-3 py-3 text-sm text-ink">
                    <p className="font-medium">{b.artist} delivered this work on {formatDate(b.project.deliveredAt)}.</p>
                    {b.project.deliveryNote && <p className="whitespace-pre-wrap text-muted">{b.project.deliveryNote}</p>}
                    <p className="text-xs text-muted">Approve it to pay the creative, or report a problem below. If you don&apos;t respond by {b.project.reviewBy && formatDate(b.project.reviewBy)}, it&apos;s approved automatically. A delivered project can&apos;t be cancelled.</p>
                    <Button size="sm" onClick={() => setConfirming({ kind: "approve", booking: b })} disabled={busyId === b.id}>Approve work…</Button>
                  </div>
                )}
                {b.status === "accepted" && b.project?.late && <div className="mt-3"><LateControls bookingId={b.id} late={b.project.late} role="venue" /></div>}
                {b.status === "accepted" && b.project?.timed && b.project.startedAt && !b.project.deliveredAt && (
                  <p className="mt-3 text-xs text-muted">{b.artist} started on {formatDate(b.project.startedAt)}.</p>
                )}
                {hasCounter && (
                  <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                    <Handshake className="h-4 w-4 shrink-0" />
                    <span>
                      {b.artist} countered with {formatMoney(b.proposedFee ?? b.fee, b.currency)}.
                    </span>
                    <div className="ml-auto flex gap-2">
                      <Button size="sm" onClick={() => setConfirming({ kind: "accept-counter", booking: b })} disabled={busyId === b.id}>
                        Review and accept…
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => setConfirming({ kind: "decline-counter", booking: b })} disabled={busyId === b.id}>
                        Decline counter…
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </CardContent>
      </Card>
      {confirming && <BookingConfirm key={`${confirming.kind}-${confirming.booking.id}`} confirming={confirming} onClose={() => setConfirming(null)} onRelease={releasePayout} onApprove={approveWork} onCounter={act} />}
    </>
  );
}

const formatDay = (iso: string) => new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short" }).format(new Date(iso));

/** Confirmation for the client's money actions: releasing a payout early, and answering a counter-offer with the new total in view. */
function BookingConfirm({ confirming, onClose, onRelease, onApprove, onCounter }: {
  confirming: { kind: "release" | "approve" | "accept-counter" | "decline-counter"; booking: VenueBookingRow };
  onClose: () => void;
  onRelease: (id: string) => Promise<string | null>;
  onApprove: (id: string) => Promise<string | null>;
  onCounter: (id: string, action: "accept-counter" | "decline-counter") => Promise<string | null>;
}) {
  const { kind, booking: b } = confirming;
  const money = (n: number) => formatMoney(n, b.currency);
  const close = (open: boolean) => { if (!open) onClose(); };

  if (kind === "release") {
    const payout = calculateMarketplaceFees(b.fee, { currency: b.currency }).artistPayoutAmount;
    return (
      <ConfirmDialog open onOpenChange={close} title={`Pay ${b.artist} now?`} confirmLabel={`Release ${money(payout)}`} workingLabel="Releasing…" irreversible onConfirm={() => onRelease(b.id)}>
        <p>{money(payout)} goes to {b.artist} straight away{b.payoutReleaseAt ? ` instead of on ${formatDay(b.payoutReleaseAt)}` : ""}.</p>
        <p>Once it&apos;s sent you can no longer open a dispute to hold this payment, so only release it if the work is done and you&apos;re happy with it.</p>
      </ConfirmDialog>
    );
  }

  if (kind === "approve") {
    return (
      <ConfirmDialog open onOpenChange={close} title={`Approve ${b.artist}'s work?`} confirmLabel="Approve work" workingLabel="Approving…" irreversible onConfirm={() => onApprove(b.id)}>
        <p>This marks the project as done and starts {b.artist}&apos;s payout of {money(calculateMarketplaceFees(b.fee, { currency: b.currency }).artistPayoutAmount)} on the usual schedule.</p>
        <p>If something is wrong, go back and report a problem instead.</p>
      </ConfirmDialog>
    );
  }

  const before = calculateMarketplaceFees(b.fee, { currency: b.currency });
  const after = calculateMarketplaceFees(b.proposedFee ?? b.fee, { currency: b.currency });
  if (kind === "decline-counter") {
    return (
      <ConfirmDialog open onOpenChange={close} title={`Decline ${b.artist}'s counter-offer?`} confirmLabel="Decline counter" workingLabel="Declining…" destructive onConfirm={() => onCounter(b.id, "decline-counter")}>
        <p>Your request stays at {money(before.performanceFee)} and goes back to {b.artist} to accept or decline. Nothing is charged.</p>
      </ConfirmDialog>
    );
  }
  return (
    <ConfirmDialog open onOpenChange={close} title={`Accept ${b.artist}'s counter-offer?`} confirmLabel={`Accept and pay ${money(after.totalChargeAmount)}`} workingLabel="Confirming payment…" onConfirm={() => onCounter(b.id, "accept-counter")}>
      <div className="space-y-1.5 rounded-lg border border-line p-3">
        <ConfirmRow label={`${b.artist}'s fee`} value={<><s className="mr-2 text-muted">{money(before.performanceFee)}</s>{money(after.performanceFee)}</>} />
        <ConfirmRow label={`Platform fee (${Math.round(after.platformFeeRate * 100)}%)`} value={money(after.platformFeeAmount)} />
        <ConfirmRow label="Card processing (estimate)" value={money(after.processorFeeEstimate)} />
        <ConfirmRow strong label="You pay" value={money(after.totalChargeAmount)} />
      </div>
      <p>This confirms the booking. The hold on your card is replaced and the new total is charged now. Your bank may ask you to approve it.</p>
    </ConfirmDialog>
  );
}
