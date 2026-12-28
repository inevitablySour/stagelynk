"use client";

import { CancelBookingButton } from "@/components/dashboard/cancel-booking-button";
import { LateControls } from "@/components/dashboard/late-controls";
import { BookingPaymentPanel } from "@/components/dashboard/booking-payment-panel";
import type { BookingPaymentPlan } from "@/lib/booking-payment-plan";
import { useState } from "react";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { useRouter } from "next/navigation";
import { Calendar, Clock, MapPin, Users, Phone, Mail, User, ChevronDown, ChevronUp, CheckCircle2, XCircle, Mic2, Handshake } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatMoney, calculateMarketplaceFees } from "@/lib/marketplace-fees";
import { isAwaitingPayout, owedForBooking } from "@/lib/earnings";
import { BOOKING_STATUS_LABEL } from "@/lib/booking-status";
import { PaymentChip } from "@/components/dashboard/payment-chip";
import { APP_NAME } from "@/config";
import { DisputeBanner } from "@/components/dashboard/dispute-banner";
import { DELIVERY_REVIEW_WINDOW_MS, type ProjectState } from "@/lib/project-status";
import type { BookingStatus } from "@/types";
import { formatDate } from "@/lib/utils";
import { MessageBookingButton } from "@/components/messages/message-booking-button";

export interface BookingRow {
  id: string;
  title: string;
  eventType: string;
  venueName: string;
  venueAddress: string;
  eventDate: string;
  startTime: string;
  endTime: string;
  fee: number;
  currency: string;
  depositAmount: number;
  audienceSize: number | null;
  loadInTime: string | null;
  soundcheckTime: string | null;
  status: BookingStatus;
  source: string;
  paymentStatus?: string;
  payoutStatus?: string;
  payoutReleaseAt?: string | null;
  payoutHoldDays?: number | null;
  refundedAmount?: number;
  requiredServices: { label: string; included: boolean; notes?: string }[];
  equipmentProvided: string[];
  contactName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  notes: string | null;
  negotiationStatus?: string;
  proposedFee?: number | null;
  proposedByUserId?: string | null;
  plan?: BookingPaymentPlan;
  responseDeadline?: string | null;
  project?: ProjectState;
}

const STATUS_TABS: { label: string; value: BookingStatus | "all" }[] = [
  { label: "All", value: "all" },
  { label: "Pending", value: "pending" },
  { label: "Accepted", value: "accepted" },
  { label: "Completed", value: "completed" },
  { label: "Declined", value: "declined" },
  { label: "Cancelled", value: "cancelled" },
];

function statusVariant(s: BookingStatus) {
  if (s === "accepted" || s === "completed") return "success" as const;
  if (s === "pending") return "warning" as const;
  return "secondary" as const;
}

export function MusicianBookingsManager({ bookings, paidOut = 0 }: { bookings: BookingRow[]; paidOut?: number }) {
  const [ask, askDialog] = useConfirm();
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<BookingStatus | "all">("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rows, setRows] = useState(bookings);
  const [counterInputs, setCounterInputs] = useState<Record<string, string>>({});
  const [showCounterForm, setShowCounterForm] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [deliverFor, setDeliverFor] = useState<string | null>(null);
  const [deliveryNotes, setDeliveryNotes] = useState<Record<string, string>>({});

  const filtered = activeTab === "all" ? rows : rows.filter((b) => b.status === activeTab);

  const act = async (id: string, action: "accept" | "decline" | "complete" | "counter", counterFee?: number) => {
    setBusyId(id);
    setActionError(null);
    try {
      const res = await fetch(`/api/bookings/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...(counterFee !== undefined ? { counterFee } : {}) }),
      });
      const json = await res.json();
      if (json.success) {
        setRows((prev) =>
          prev.map((b) =>
            b.id === id
              ? {
                  ...b,
                  status: json.data.status,
                  negotiationStatus: json.data.negotiationStatus,
                  proposedFee: json.data.proposedFee,
                  proposedByUserId: json.data.proposedByUserId,
                  responseDeadline: json.data.responseDeadline,
                  fee: json.data.fee,
                }
              : b
          )
        );
        setShowCounterForm(null);
        router.refresh();
      } else {
        setActionError(json.message ?? "That action couldn't be completed.");
      }
    } finally {
      setBusyId(null);
    }
  };

  const projectAct = async (id: string, action: "start-work" | "deliver", deliveryNote?: string) => {
    setBusyId(id);
    setActionError(null);
    try {
      const json = await (await fetch(`/api/bookings/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...(deliveryNote ? { deliveryNote } : {}) }),
      })).json();
      if (json.success) {
        setRows((prev) => prev.map((b) => (b.id === id && b.project ? { ...b, project: { ...b.project, startedAt: json.data.workStartedAt, deliveredAt: json.data.deliveredAt, deliveryNote: json.data.deliveryNote, reviewBy: json.data.deliveredAt ? new Date(new Date(json.data.deliveredAt).getTime() + DELIVERY_REVIEW_WINDOW_MS).toISOString() : null } } : b)));
        setDeliverFor(null);
        router.refresh();
      } else {
        setActionError(json.message ?? "That didn't go through.");
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      {askDialog}
      <dl className="mb-4 flex flex-wrap gap-x-6 gap-y-1 text-sm">
        <div className="flex gap-2"><dt className="text-muted">Paid out</dt><dd className="font-semibold tabular-nums text-ink">{formatMoney(paidOut)}</dd></div>
        <div className="flex gap-2"><dt className="text-muted">Booked, not paid out yet</dt><dd className="font-semibold tabular-nums text-ink">{formatMoney(rows.filter(isAwaitingPayout).reduce((sum, b) => sum + owedForBooking(b), 0))}</dd></div>
      </dl>

      <div className="mb-6 flex flex-wrap gap-2" role="group" aria-label="Show bookings">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab.value}
            type="button"
            aria-pressed={activeTab === tab.value}
            onClick={() => setActiveTab(tab.value)}
            className={`rounded-full border px-4 py-1.5 text-xs font-medium transition-colors pointer-coarse:py-2.5 pointer-coarse:text-sm ${
              activeTab === tab.value ? "border-wine-500 bg-wine-100 text-wine-700" : "border-line text-muted hover:border-line-strong"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="space-y-4">
        {filtered.map((booking) => {
          const fees = calculateMarketplaceFees(booking.fee, { currency: booking.currency });
          const open = expandedId === booking.id;
          return (
            <Card key={booking.id} id={booking.id} className="scroll-mt-20 target:ring-2 target:ring-brand/50">
              <button type="button" className="w-full text-left" aria-expanded={open} aria-controls={`${booking.id}-details`} onClick={() => setExpandedId(open ? null : booking.id)}>
                <CardContent className="p-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex-1 min-w-0">
                      <div className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-1 sm:flex-nowrap">
                        <span className="min-w-0 font-semibold text-ink sm:truncate">{booking.title}</span>
                        <Badge variant={statusVariant(booking.status)}>{BOOKING_STATUS_LABEL[booking.status]}</Badge>
                        {booking.source === "job_application" && <Badge variant="secondary">From an open call</Badge>}
                      </div>
                      <p className="text-sm text-muted">{booking.venueName}</p>
                      <div className="mt-1.5 flex flex-wrap gap-3 text-xs text-muted">
                        <span className="flex items-center gap-1"><Calendar className="h-3 w-3" />{formatDate(booking.eventDate)}</span>
                        <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{booking.startTime} – {booking.endTime}</span>
                        {booking.venueAddress && <span className="flex items-center gap-1"><MapPin className="h-3 w-3" />{booking.venueAddress}</span>}
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-3 sm:justify-end">
                      <span className="flex flex-col items-start gap-1 sm:items-end">
                        <span className="text-lg font-bold tabular-nums text-ink">{formatMoney(booking.fee, booking.currency)}</span>
                        <PaymentChip booking={booking} viewer="creative" />
                      </span>
                      {open ? <ChevronUp className="h-4 w-4 text-muted" /> : <ChevronDown className="h-4 w-4 text-muted" />}
                    </div>
                  </div>
                </CardContent>
              </button>
              {open && (
                <CardContent id={`${booking.id}-details`} className="border-t border-line px-5 pb-5 pt-4">
                  <div className="mb-4"><MessageBookingButton bookingId={booking.id} name={booking.venueName} messagesPath="/musician/p2p/messages" /></div>
                  <div className="grid gap-6 md:grid-cols-2">
                    <div>
                      <h4 className="text-sm font-semibold text-ink mb-3">Event Information</h4>
                      <dl className="space-y-2 text-sm">
                        <div className="flex justify-between"><dt className="text-muted">Event type</dt><dd className="font-medium">{booking.eventType}</dd></div>
                        {booking.audienceSize != null && (
                          <div className="flex justify-between"><dt className="text-muted">Audience</dt><dd className="font-medium flex items-center gap-1"><Users className="h-3 w-3" />{booking.audienceSize}</dd></div>
                        )}
                        {booking.loadInTime && <div className="flex justify-between"><dt className="text-muted">Load-in</dt><dd className="font-medium">{booking.loadInTime}</dd></div>}
                        {booking.soundcheckTime && <div className="flex justify-between"><dt className="text-muted">Soundcheck</dt><dd className="font-medium">{booking.soundcheckTime}</dd></div>}
                      </dl>
                      {booking.notes && <p className="mt-3 text-sm text-muted bg-sand-100 rounded-lg p-3">{booking.notes}</p>}
                    </div>
                    <div>
                      <h4 className="text-sm font-semibold text-ink mb-3">Payment</h4>
                      <dl className="space-y-2 text-sm">
                        <div className="flex justify-between"><dt className="text-muted">Agreed fee</dt><dd className="font-medium tabular-nums">{formatMoney(fees.performanceFee, fees.currency)}</dd></div>
                        {booking.depositAmount > 0 && <div className="flex justify-between"><dt className="text-muted">Of which deposit</dt><dd className="tabular-nums">{formatMoney(booking.depositAmount, booking.currency)}</dd></div>}
                        {(booking.refundedAmount ?? 0) > 0 && <div className="flex justify-between"><dt className="text-muted">Refunded to the client</dt><dd className="tabular-nums">{formatMoney(booking.refundedAmount ?? 0, booking.currency)}</dd></div>}
                        <hr className="border-line" />
                        <div className="flex justify-between"><dt className="font-semibold text-ink">You receive</dt><dd className="font-bold tabular-nums text-brand">{formatMoney(owedForBooking(booking), fees.currency)}</dd></div>
                      </dl>
                      <p className="mt-2 text-xs text-muted">The client pays {formatMoney(fees.totalChargeAmount, fees.currency)}: your fee plus the {(fees.platformFeeRate * 100).toFixed(0)}% platform fee and card processing. Nothing is taken from your fee.</p>
                      <div className="mt-2"><PaymentChip booking={booking} viewer="creative" showDetail /></div>
                      {booking.payoutStatus === "pending" && booking.payoutReleaseAt && (booking.status === "completed" || booking.status === "cancelled") && (
                        <p className="mt-3 text-xs text-muted">
                          Payout expected {formatDate(booking.payoutReleaseAt)}.
                          {(booking.payoutHoldDays ?? 1) > 1 && ` It is held ${booking.payoutHoldDays} days because you or the client are new to ${APP_NAME}. This gets faster as accounts complete bookings without issues.`}
                        </p>
                      )}
                      {booking.status === "cancelled" && (booking.refundedAmount ?? 0) > 0 && <p className="mt-2 text-xs text-muted">The client was refunded {formatMoney(booking.refundedAmount ?? 0, booking.currency)}.</p>}
                    </div>
                    {booking.requiredServices.length > 0 && (
                      <div>
                        <h4 className="text-sm font-semibold text-ink mb-3">Required Services</h4>
                        <ul className="space-y-1.5">
                          {booking.requiredServices.map((svc) => (
                            <li key={svc.label} className="flex items-start gap-2 text-sm">
                              {svc.included ? <CheckCircle2 className="h-4 w-4 text-emerald-700 mt-0.5 shrink-0" /> : <XCircle className="h-4 w-4 text-muted mt-0.5 shrink-0" />}
                              <div>
                                <span className={svc.included ? "text-ink" : "text-muted"}>{svc.label}</span>
                                {svc.notes && <span className="ml-1 text-xs text-muted">({svc.notes})</span>}
                              </div>
                            </li>
                          ))}
                        </ul>
                        {booking.equipmentProvided.length > 0 && (
                          <div className="mt-3">
                            <span className="text-xs font-medium text-muted">Equipment provided:</span>
                            <div className="flex flex-wrap gap-1.5 mt-1">
                              {booking.equipmentProvided.map((e) => <Badge key={e} variant="secondary" className="text-xs">{e}</Badge>)}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                    {(booking.contactName || booking.contactEmail || booking.contactPhone) && (
                      <div>
                        <h4 className="text-sm font-semibold text-ink mb-3">Client contact</h4>
                        <dl className="space-y-2 text-sm">
                          {booking.contactName && <div className="flex items-center gap-2 text-muted"><User className="h-3.5 w-3.5" />{booking.contactName}</div>}
                          {booking.contactEmail && <div className="flex items-center gap-2 text-muted"><Mail className="h-3.5 w-3.5" />{booking.contactEmail}</div>}
                          {booking.contactPhone && <div className="flex items-center gap-2 text-muted"><Phone className="h-3.5 w-3.5" />{booking.contactPhone}</div>}
                        </dl>
                      </div>
                    )}
                  </div>
                  {actionError && expandedId === booking.id && (
                    <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{actionError}</p>
                  )}
                  {booking.source === "job_application" && booking.status === "pending" && booking.paymentStatus !== "paid" && <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">The client is completing payment for this application. This is not a confirmed booking yet; no acceptance is needed from you.</p>}

                  {booking.source === "direct_request" && booking.negotiationStatus === "counter_pending" && booking.proposedByUserId && (
                    <div className="mt-5 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                      <Handshake className="h-4 w-4 shrink-0" />
                      You countered with {formatMoney(booking.proposedFee ?? booking.fee, booking.currency)}. Waiting on the client&apos;s response.
                      {booking.responseDeadline && (
                        <span className="ml-auto text-xs text-amber-600">
                          Expires {new Date(booking.responseDeadline).toLocaleString()}
                        </span>
                      )}
                    </div>
                  )}

                  {booking.source === "direct_request" && booking.negotiationStatus === "pending_response" && (
                    <div className="mt-5 border-t border-line pt-4">
                      {booking.responseDeadline && (
                        <p className="mb-3 text-xs text-muted">
                          Respond by {new Date(booking.responseDeadline).toLocaleString()} or this request expires automatically.
                        </p>
                      )}
                      <div className="flex flex-wrap gap-3">
                        <Button size="sm" onClick={() => act(booking.id, "accept")} disabled={busyId === booking.id}>
                          <CheckCircle2 className="mr-1 h-4 w-4" /> Accept
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => act(booking.id, "decline")} disabled={busyId === booking.id}>
                          <XCircle className="mr-1 h-4 w-4" /> Decline
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setShowCounterForm(showCounterForm === booking.id ? null : booking.id)}
                          disabled={busyId === booking.id}
                        >
                          <Handshake className="mr-1 h-4 w-4" /> Counter
                        </Button>
                      </div>
                      {showCounterForm === booking.id && (
                        <div className="mt-3 flex items-center gap-2">
                          <Input
                            type="number"
                            min={1}
                            aria-label={`Your counter offer (${booking.currency})`}
                            placeholder={`Your counter (${booking.currency})`}
                            className="max-w-[200px]"
                            value={counterInputs[booking.id] ?? ""}
                            onChange={(e) => setCounterInputs((prev) => ({ ...prev, [booking.id]: e.target.value }))}
                          />
                          <Button
                            size="sm"
                            onClick={() => {
                              const value = Number(counterInputs[booking.id]);
                              if (value > 0) act(booking.id, "counter", value);
                            }}
                            disabled={busyId === booking.id || !counterInputs[booking.id]}
                          >
                            Send counter
                          </Button>
                        </div>
                      )}
                    </div>
                  )}

                  {booking.source === "job_application" && booking.status === "pending" && booking.paymentStatus === "paid" && (
                    <div className="mt-5 flex gap-3 border-t border-line pt-4">
                      <p className="text-sm text-muted">The client has paid. We&apos;re finishing the booking on our side; you don&apos;t need to accept it again.</p>
                    </div>
                  )}

                  {booking.status === "accepted" && booking.project?.timed && (
                    <div className="mt-5 space-y-3 border-t border-line pt-4">
                      {booking.project.late && <LateControls bookingId={booking.id} late={booking.project.late} role="musician" />}
                      {booking.project.deliveredAt ? (
                        <p className="rounded-lg border border-line bg-sand-100 px-3 py-2 text-sm text-muted">
                          You delivered this work on {formatDate(booking.project.deliveredAt)}. The client can approve it or report a problem.
                          {booking.project.reviewBy && ` If they don't respond by ${formatDate(booking.project.reviewBy)}, it's approved automatically and your payout is scheduled.`}
                        </p>
                      ) : (
                        <>
                          <div className="flex flex-wrap gap-3">
                            {!booking.project.startedAt && (
                              <Button size="sm" variant="outline" disabled={busyId === booking.id} onClick={async () => { if (await ask({ title: "Mark this project as started?", body: "From now on the client can no longer cancel for a full refund.", confirmLabel: "Mark as started", irreversible: true })) projectAct(booking.id, "start-work"); }}>
                                Mark as started
                              </Button>
                            )}
                            <Button size="sm" onClick={() => setDeliverFor(deliverFor === booking.id ? null : booking.id)} disabled={busyId === booking.id}>
                              <Mic2 className="mr-1 h-4 w-4" /> Deliver work
                            </Button>
                            <CancelBookingButton bookingId={booking.id} label="Cancel booking" />
                          </div>
                          {booking.project.startedAt && <p className="text-xs text-muted">Started on {formatDate(booking.project.startedAt)}.</p>}
                          {deliverFor === booking.id && (
                            <div className="space-y-2">
                              <label className="block text-xs font-medium text-muted" htmlFor={`delivery-${booking.id}`}>Where can the client find the finished work? Add a link and any notes.</label>
                              <textarea id={`delivery-${booking.id}`} rows={3} maxLength={2000} className="w-full rounded-lg border border-field bg-surface px-3 py-2 text-sm" value={deliveryNotes[booking.id] ?? ""} onChange={(e) => setDeliveryNotes((prev) => ({ ...prev, [booking.id]: e.target.value }))} />
                              <p className="text-xs text-muted">Once delivered, the client can&apos;t cancel. They approve it or report a problem; if they don&apos;t answer within 3 days it&apos;s approved automatically.</p>
                              <Button size="sm" disabled={busyId === booking.id || (deliveryNotes[booking.id] ?? "").trim().length < 5} onClick={() => projectAct(booking.id, "deliver", (deliveryNotes[booking.id] ?? "").trim())}>Send delivery</Button>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}
                  {booking.status === "accepted" && !booking.project?.timed && (
                    <div className="mt-5 flex gap-3 border-t border-line pt-4">
                      <Button size="sm" variant="outline" onClick={() => act(booking.id, "complete")} disabled={busyId === booking.id}>
                        <Mic2 className="mr-1 h-4 w-4" /> Mark Completed
                      </Button>
                      <CancelBookingButton bookingId={booking.id} label="Cancel booking" />
                    </div>
                  )}
                  {booking.plan && <BookingPaymentPanel bookingId={booking.id} fee={booking.fee} currency={booking.currency} plan={booking.plan} viewerRole="musician" paymentStatus={booking.paymentStatus} active={booking.status === "accepted" || booking.status === "completed"} />}
                  {(booking.status === "accepted" || booking.status === "completed") && (booking.paymentStatus === "paid" || booking.plan?.paymentStructure === "milestone") && (
                    <DisputeBanner bookingId={booking.id} viewerRole="musician" canFile />
                  )}
                </CardContent>
              )}
            </Card>
          );
        })}
        {filtered.length === 0 && (
          <div className="text-center py-16 text-muted">
            <Calendar className="mx-auto h-10 w-10 mb-3" />
            <p>No bookings matching this filter.</p>
          </div>
        )}
      </div>
    </>
  );
}
