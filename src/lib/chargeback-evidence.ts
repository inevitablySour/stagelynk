import type Stripe from "stripe";
import { stripe, fromMinorUnits } from "@/lib/stripe";
import { prisma } from "@/lib/db";
import { siteUrl } from "@/lib/site-url";
import { CURRENT_TERMS_VERSION } from "@/config";
import { FULL_REFUND_DAYS, HALF_REFUND_DAYS, PROJECT_FREE_CANCEL_HOURS } from "@/lib/cancellation-policy";

/** The text boxes of a Stripe dispute that we fill in. Files are not used: everything is written out as text. */
export const EVIDENCE_FIELDS = [
  "product_description", "service_date", "customer_name", "customer_email_address",
  "cancellation_policy_disclosure", "refund_policy_disclosure", "refund_refusal_explanation",
  "access_activity_log", "uncategorized_text",
] as const;
export type EvidenceField = (typeof EVIDENCE_FIELDS)[number];
export type EvidenceDraft = Record<EvidenceField, string>;

/** Stripe accepts up to 20,000 characters in each box. */
const MAX_FIELD = 19_000;
const OPEN_STATUSES = ["needs_response", "warning_needs_response"];
const day = (d?: Date | null) => (d ? d.toISOString().slice(0, 10) : "");
const stamp = (d?: Date | null) => (d ? d.toISOString().replace("T", " ").slice(0, 16) + " UTC" : "");
const money = (amount: number, currency = "EUR") => `${currency.toUpperCase()} ${amount.toFixed(2)}`;
const clip = (text: string) => (text.length > MAX_FIELD ? `${text.slice(0, MAX_FIELD - 20)}\n[shortened]` : text);

const intentOf = (value: string | Stripe.PaymentIntent | null | undefined) => (typeof value === "string" ? value : value?.id);

/** Every payment intent that belongs to the booking: the main payment, a balance payment and each recorded charge. */
export async function bookingIntentIds(bookingId: string) {
  const booking = await prisma.booking.findUnique({ where: { id: bookingId }, select: { stripePaymentIntentId: true, balancePaymentIntentId: true } });
  const transactions = await prisma.marketplaceTransaction.findMany({ where: { bookingId, providerPaymentId: { not: null } }, select: { providerPaymentId: true } });
  return [...new Set([booking?.stripePaymentIntentId, booking?.balancePaymentIntentId, ...transactions.map((t) => t.providerPaymentId)].filter((id): id is string => !!id))];
}

/** The disputes Stripe holds for a booking, newest first. */
export async function disputesForBooking(bookingId: string) {
  const found: Stripe.Dispute[] = [];
  for (const intent of await bookingIntentIds(bookingId)) {
    const list = await stripe.disputes.list({ payment_intent: intent, limit: 10 });
    found.push(...list.data);
  }
  return found.sort((a, b) => b.created - a.created);
}

export interface DisputeSummary {
  id: string; status: string; reason: string; amount: number; currency: string;
  dueBy: string | null; submitted: boolean; open: boolean; pastDue: boolean; evidence: Partial<Record<EvidenceField, string>>;
}

export function summarizeDispute(d: Stripe.Dispute): DisputeSummary {
  const evidence: Partial<Record<EvidenceField, string>> = {};
  for (const key of EVIDENCE_FIELDS) { const value = d.evidence?.[key]; if (value) evidence[key] = value; }
  return {
    id: d.id, status: d.status, reason: d.reason, amount: fromMinorUnits(d.amount), currency: d.currency.toUpperCase(),
    dueBy: d.evidence_details?.due_by ? new Date(d.evidence_details.due_by * 1000).toISOString() : null,
    submitted: (d.evidence_details?.submission_count ?? 0) > 0,
    open: OPEN_STATUSES.includes(d.status), pastDue: !!d.evidence_details?.past_due, evidence,
  };
}

/** How the card was authenticated, which is the strongest single piece of evidence against a fraud claim. */
async function authenticationLine(intentId: string) {
  const intent = await stripe.paymentIntents.retrieve(intentId, { expand: ["latest_charge"] }).catch(() => null);
  const charge = intent && typeof intent.latest_charge === "object" ? intent.latest_charge : null;
  const card = charge?.payment_method_details?.card;
  if (!charge || !card) return null;
  const tds = card.three_d_secure;
  return `Charge ${charge.id}: ${card.brand ?? "card"} ending ${card.last4 ?? "????"}, ${tds ? `3D Secure ${tds.version ?? ""} authentication ${tds.result ?? "completed"} (${tds.authentication_flow ?? "challenge"})` : "no 3D Secure recorded"}${card.network_token?.used ? ", network token used" : ""}; CVC check ${charge.payment_method_details?.card?.checks?.cvc_check ?? "n/a"}, postcode check ${card.checks?.address_postal_code_check ?? "n/a"}.`;
}

/** Plain-language account of the whole booking, assembled from our records. Nothing in it is invented: every line comes from a stored fact. */
export async function buildEvidenceDraft(bookingId: string, dispute?: Stripe.Dispute): Promise<EvidenceDraft | null> {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: {
      musician: { select: { stageName: true } },
      venue: { select: { venueName: true, user: { select: { name: true, email: true, termsAcceptedAt: true, termsVersion: true, createdAt: true } } } },
      milestones: { orderBy: { order: "asc" } },
      transactions: { orderBy: { createdAt: "asc" } },
      disputes: { select: { kind: true, status: true, createdAt: true, initiatedBy: true, reason: true, resolutionNotes: true } },
      extensions: { orderBy: { createdAt: "asc" }, select: { round: true, reason: true, status: true, createdAt: true, decidedAt: true } },
      review: { select: { rating: true, comment: true, createdAt: true } },
      projectApplication: { select: { coverMessage: true } },
      jobApplication: { select: { coverMessage: true } },
    },
  });
  if (!booking) return null;
  const client = booking.venue.user;
  const events = await prisma.auditLog.findMany({
    where: { targetType: "Booking", targetId: bookingId, event: { notIn: ["message"] } },
    orderBy: { occurredAt: "asc" }, select: { event: true, occurredAt: true }, take: 80,
  });
  const isProject = booking.source === "project_application" || booking.eventType === "Project";
  const kind = isProject ? "a deliverable creative project" : "a booking for a live or in-person service";

  const paid = booking.transactions.filter((t) => t.providerPaymentId);
  const authLines: string[] = [];
  for (const t of paid) { const line = await authenticationLine(t.providerPaymentId!); if (line) authLines.push(line); }
  if (authLines.length === 0 && dispute) { const line = await authenticationLine(intentOf(dispute.payment_intent) ?? ""); if (line) authLines.push(line); }

  const product = [
    `IndieCentral is an online marketplace where clients hire independent creatives (musicians, filmmakers, designers and other freelancers). The client in this case, ${booking.venue.venueName}, hired ${booking.musician.stageName} through the platform for ${kind}: "${booking.title}" (${booking.eventType}).`,
    `Agreed fee ${money(booking.fee, booking.currency)}; the client was shown the full price, including the ${(booking.platformFeeRate * 100).toFixed(0)}% platform fee, before confirming. Payment structure: ${booking.paymentStructure.replace("_", " ")}.`,
    isProject ? `Delivery date agreed: ${day(booking.dueDate ?? booking.eventDate)}.` : `Event date: ${day(booking.eventDate)}, ${booking.startTime} to ${booking.endTime}${booking.venueAddress ? ` at ${booking.venueAddress}` : ""}.`,
  ].join("\n");

  const timeline: string[] = [`${stamp(booking.createdAt)}  Booking created by the client.`];
  if (booking.creatorRespondedAt) timeline.push(`${stamp(booking.creatorRespondedAt)}  The creative responded to the request.`);
  for (const t of paid) timeline.push(`${stamp(t.paidAt ?? t.createdAt)}  Payment (${t.transactionType}) of ${money(t.totalChargeAmount ?? 0, booking.currency)} ${t.status}.`);
  if (booking.workStartedAt) timeline.push(`${stamp(booking.workStartedAt)}  The creative started the work.`);
  for (const m of booking.milestones) {
    if (m.fundedAt) timeline.push(`${stamp(m.fundedAt)}  Client paid milestone "${m.label}" (${money(m.amount, booking.currency)}).`);
    if (m.submittedAt) timeline.push(`${stamp(m.submittedAt)}  Creative handed in milestone "${m.label}".`);
    if (m.approvedAt) timeline.push(`${stamp(m.approvedAt)}  Client approved milestone "${m.label}".`);
  }
  if (booking.deliveredAt) timeline.push(`${stamp(booking.deliveredAt)}  Creative handed in the finished work${booking.deliveryNote ? `: "${booking.deliveryNote.slice(0, 300)}"` : "."}`);
  if (booking.deliveryApprovedAt) timeline.push(`${stamp(booking.deliveryApprovedAt)}  Client approved the delivered work.`);
  for (const e of events) timeline.push(`${stamp(e.occurredAt)}  Platform record: ${e.event.replace(/_/g, " ")}.`);
  if (booking.status === "completed") timeline.push(`Booking status: completed.`);
  const unique = [...new Set(timeline)].sort();

  const policy = [
    `Cancellation and refund terms are in the Terms of Service (${siteUrl("/terms")}), which every client accepts when creating an account${client.termsAcceptedAt ? `; this client accepted version ${client.termsVersion ?? CURRENT_TERMS_VERSION} on ${day(client.termsAcceptedAt)}` : ""}.`,
    `Events: full refund when cancelled more than ${FULL_REFUND_DAYS} days before the date, 50% between ${HALF_REFUND_DAYS} and ${FULL_REFUND_DAYS} days, none under ${HALF_REFUND_DAYS} days. Projects: free to cancel within ${PROJECT_FREE_CANCEL_HOURS} hours of the creative accepting; after that, steps already carried out are kept. If the creative cancels, the client is refunded in full. Approved work is never refunded through cancellation.`,
  ].join("\n");

  const refund = booking.refundedAmount > 0
    ? `${money(booking.refundedAmount, booking.currency)} of this payment has already been refunded to the client. `
    : "No refund was requested through the platform before this dispute was filed. ";
  const disputeRows = booking.disputes.map((d) => `${day(d.createdAt)}: ${d.kind} (${d.status})`);

  const quote = (text: string | null | undefined) => (text ?? "").trim().replace(/\s+/g, " ").slice(0, 600);
  const written: string[] = [];
  const addWritten = (when: Date | null | undefined, who: string, text: string | null | undefined) => { const q = quote(text); if (q) written.push(`${stamp(when)}  ${who}: "${q}"`); };
  addWritten(booking.createdAt, "Request notes", booking.notes);
  addWritten(booking.createdAt, "The creative's application message", booking.projectApplication?.coverMessage || booking.jobApplication?.coverMessage);
  for (const e of booking.extensions) { addWritten(e.createdAt, `Creative asked for more time (request ${e.round})`, e.reason); if (e.decidedAt) written.push(`${stamp(e.decidedAt)}  The client ${e.status} that request.`); }
  for (const d of booking.disputes) { addWritten(d.createdAt, `${d.initiatedBy === "venue" ? "The client" : "The creative"} raised a ${d.kind.replace(/_/g, " ")} on the platform`, d.reason); addWritten(null, "Our resolution notes", d.resolutionNotes); }
  if (booking.review) addWritten(booking.review.createdAt, `The client left a ${booking.review.rating}/5 review of the creative's work`, booking.review.comment || "(no comment)");
  written.sort();

  const draft: EvidenceDraft = {
    product_description: product,
    service_date: day(isProject ? booking.deliveryApprovedAt ?? booking.deliveredAt ?? booking.dueDate ?? booking.eventDate : booking.eventDate),
    customer_name: client.name || booking.venue.venueName,
    customer_email_address: client.email,
    cancellation_policy_disclosure: policy,
    refund_policy_disclosure: policy,
    refund_refusal_explanation: `${refund}${disputeRows.length ? `Disputes raised on the platform: ${disputeRows.join("; ")}. ` : "The client did not open a dispute or ask for a refund through the platform. "}[Admin: edit this to explain why a refund is not owed, for example that the work was delivered and approved.]`,
    access_activity_log: [
      `Client account created ${stamp(client.createdAt)}; terms accepted ${stamp(client.termsAcceptedAt)}.`,
      authLines.length ? `Card authentication:\n${authLines.join("\n")}` : "Card authentication: no record found.",
    ].join("\n"),
    uncategorized_text: `Timeline of this booking, from our records:\n${unique.join("\n")}${written.length ? `\n\nWritten exchanges on the platform about this booking (word for word, shortened where long):\n${written.join("\n")}` : ""}`,
  };
  for (const key of EVIDENCE_FIELDS) draft[key] = clip(draft[key]);
  return draft;
}

export class EvidenceError extends Error {}

/** Saves the evidence on the dispute at Stripe, and submits it only when asked: a submission cannot be changed afterwards. */
export async function saveEvidence(bookingId: string, disputeId: string, fields: Partial<EvidenceDraft>, submit: boolean) {
  const dispute = await stripe.disputes.retrieve(disputeId).catch(() => null);
  if (!dispute) throw new EvidenceError("That dispute was not found at Stripe.");
  const intents = await bookingIntentIds(bookingId);
  const mine = intents.includes(intentOf(dispute.payment_intent) ?? "");
  if (!mine) throw new EvidenceError("That dispute does not belong to this booking.");
  if (!OPEN_STATUSES.includes(dispute.status)) throw new EvidenceError("This dispute is no longer open for evidence.");
  if (dispute.evidence_details?.past_due) throw new EvidenceError("The deadline for evidence has passed.");
  const evidence: Record<string, string> = {};
  for (const key of EVIDENCE_FIELDS) { const value = fields[key]; if (typeof value === "string") evidence[key] = clip(value.trim()); }
  const updated = await stripe.disputes.update(disputeId, { evidence, submit });
  return summarizeDispute(updated);
}
