/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Chargeback evidence pack against Stripe TEST mode: a card that is charged and then disputed,
 * the webhook handlers, the evidence draft, saving and submitting it, and won / lost outcomes.
 * Needs the app running (BASE, default http://localhost:3100).
 */
import Stripe from "stripe";
import { encode } from "next-auth/jwt";
import { prisma } from "../src/lib/db";
import { handleChargebackCreated, handleChargebackClosed } from "../src/lib/stripe-events";

if (!(process.env.STRIPE_SECRET_KEY ?? "").startsWith("sk_test")) { console.error("Stripe test keys only."); process.exit(1); }
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);
const BASE = process.env.BASE ?? "http://localhost:3100";
const TAG = `tmp-cb-${Date.now()}`; const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET!; const cn = "authjs.session-token";
const results: boolean[] = [];
const check = (n: string, ok: boolean, d = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n}${d ? "  [" + d + "]" : ""}`); };
const mk = async (role: any, s: string, name: string) => { const id = `${TAG}-${s}`; const u = await prisma.user.create({ data: { id, email: `${id}@example.test`, name, role, termsAcceptedAt: new Date(), termsVersion: "2026-11-20" } }); return { id, role, email: u.email, name }; };
const api = async (method: string, path: string, u: any, body?: any) => {
  const cookie = u ? `${cn}=${await encode({ token: { sub: u.id, role: u.role, sessionVersion: 0, name: u.name, email: u.email }, secret, salt: cn })}` : "";
  const r = await fetch(`${BASE}${path}`, { method, headers: { "Content-Type": "application/json", Cookie: cookie }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json().catch(() => null) };
};
async function disputeFor(pi: string) { for (let i = 0; i < 30; i++) { const l = await stripe.disputes.list({ payment_intent: pi, limit: 1 }); if (l.data[0]) return l.data[0]; await new Promise((r) => setTimeout(r, 1000)); } throw new Error("no dispute appeared"); }
async function waitStatus(id: string, want: string) { for (let i = 0; i < 40; i++) { const d = await stripe.disputes.retrieve(id); if (d.status === want) return d; await new Promise((r) => setTimeout(r, 1500)); } return stripe.disputes.retrieve(id); }

const bookingIds: string[] = [];
async function scenario(label: string, u: { admin: any; client: any; artist: any }, venueId: string, musicianId: string) {
  const pi = await stripe.paymentIntents.create({ amount: 10685, currency: "eur", payment_method: "pm_card_createDispute", confirm: true, automatic_payment_methods: { enabled: true, allow_redirects: "never" }, metadata: { tmp: "cb-test" } });
  const when = new Date(Date.now() - 10 * 86400000);
  const b = await prisma.booking.create({ data: { musicianId, venueId, title: `Chargeback ${label}`, eventType: "Project", eventDate: when, dueDate: when, startTime: "00:00", endTime: "00:00", fee: 100, notes: "Please deliver a two minute cut for our launch.", platformFeeAmount: 5, totalChargeAmount: 106.85, netPayoutAmount: 100, status: "completed", paymentStatus: "paid", payoutStatus: "pending", source: "project_application", stripePaymentIntentId: pi.id, deliveredAt: new Date(Date.now() - 12 * 86400000), deliveryApprovedAt: new Date(Date.now() - 11 * 86400000), createdAt: new Date(Date.now() - 20 * 86400000) } });
  bookingIds.push(b.id);
  await prisma.marketplaceTransaction.create({ data: { bookingId: b.id, provider: "stripe", providerPaymentId: pi.id, transactionType: "full", performanceFee: 100, platformFeeAmount: 5, totalChargeAmount: 106.85, artistPayoutAmount: 100, status: "paid", paidAt: new Date(Date.now() - 19 * 86400000) } as any });
  const dispute = await disputeFor(pi.id);
  return { b, pi, dispute };
}

try {
  const admin = await mk("admin", "ad", "CB Admin"), client = await mk("venue", "v", "CB Client"), artist = await mk("musician", "a", "CB Artist");
  const m = await prisma.musicianProfile.create({ data: { userId: artist.id, stageName: "CB Creative" } });
  const v = await prisma.venueProfile.create({ data: { userId: client.id, venueName: "CB Client Co" } });
  const u = { admin, client, artist };

  // ----- won -----
  const w = await scenario("won", u, v.id, m.id);
  check("Stripe raised a real dispute on the test payment", w.dispute.status === "needs_response", `${w.dispute.reason}/${w.dispute.status}`);
  await handleChargebackCreated(w.dispute);
  const frozen = await prisma.booking.findUniqueOrThrow({ where: { id: w.b.id } });
  check("webhook (created): the payout is frozen and the booking is marked", !!frozen.payoutsFrozenAt && !!frozen.chargebackAt);

  check("non-admins can't see chargebacks", (await api("GET", "/api/admin/chargebacks", client)).status === 403 && (await api("GET", `/api/admin/chargebacks/${w.b.id}`, null)).status !== 200);
  const list = await api("GET", "/api/admin/chargebacks", admin);
  const row = list.json?.data?.find((r: any) => r.id === w.b.id);
  check("admin list shows the chargeback with status, reason and a deadline", list.status === 200 && row?.disputes?.[0]?.status === "needs_response" && !!row.disputes[0].dueBy && row.disputes[0].open === true);

  await prisma.review.create({ data: { bookingId: w.b.id, reviewerId: client.id, musicianId: m.id, rating: 5, comment: "Great work, exactly what we asked for." } });
  const draft = await api("GET", `/api/admin/chargebacks/${w.b.id}`, admin);
  const d = draft.json?.data?.draft ?? {};
  check("the evidence draft is built from our records", draft.status === 200 && d.customer_name === "CB Client" && d.customer_email_address === client.email && /CB Client Co/.test(d.product_description) && /CB Creative/.test(d.product_description));
  check("  it includes the timeline: payment, delivery and approval", /Payment \(full\)/.test(d.uncategorized_text) && /handed in the finished work/.test(d.uncategorized_text) && /approved the delivered work/.test(d.uncategorized_text));
  check("  it includes the cancellation terms and the terms the client accepted", /14 days/.test(d.cancellation_policy_disclosure) && /2026-11-20/.test(d.cancellation_policy_disclosure));
  check("  it includes how the card was authenticated", /Charge ch_|card ending/.test(d.access_activity_log), d.access_activity_log?.split("\n")[1]?.slice(0, 120));
  check("  it quotes the client's own words: request notes and a 5/5 review of the work", /two minute cut/.test(d.uncategorized_text) && /5\/5 review/.test(d.uncategorized_text) && /exactly what we asked for/.test(d.uncategorized_text));
  check("  it no longer claims a message count", !/exchanged \d+ message/.test(JSON.stringify(d)));

  check("evidence for a different booking is refused", (await api("POST", `/api/admin/chargebacks/${(await prisma.booking.findFirstOrThrow({ where: { id: { not: w.b.id }, stripePaymentIntentId: { not: null } }, select: { id: true } })).id}`, admin, { disputeId: w.dispute.id, submit: false, fields: { uncategorized_text: "x" } })).status === 400);
  const saveDraft = await api("POST", `/api/admin/chargebacks/${w.b.id}`, admin, { disputeId: w.dispute.id, submit: false, fields: d });
  const afterSave = await stripe.disputes.retrieve(w.dispute.id);
  check("saving a draft stores it at Stripe without submitting", saveDraft.status === 200 && afterSave.evidence.customer_email_address === client.email && (afterSave.evidence_details?.submission_count ?? 0) === 0 && afterSave.status === "needs_response");
  const reload = await api("GET", `/api/admin/chargebacks/${w.b.id}`, admin);
  check("  reopening shows the saved draft", reload.json?.data?.draft?.product_description === d.product_description);

  const submit = await api("POST", `/api/admin/chargebacks/${w.b.id}`, admin, { disputeId: w.dispute.id, submit: true, fields: { ...d, uncategorized_text: "winning_evidence" } });
  check("submitting sends the evidence to the bank", submit.status === 200 && submit.json?.data?.submitted === true, JSON.stringify(submit.json).slice(0, 150));
  const won = await waitStatus(w.dispute.id, "won");
  check("Stripe's test outcome: the dispute is won", won.status === "won", won.status);
  await handleChargebackClosed(won);
  const unfrozen = await prisma.booking.findUniqueOrThrow({ where: { id: w.b.id } });
  check("webhook (closed, won): payout unfrozen and the mark cleared", !unfrozen.payoutsFrozenAt && !unfrozen.chargebackAt && unfrozen.paymentStatus === "paid");
  check("evidence actions were audited", (await prisma.auditLog.count({ where: { targetId: w.b.id, event: { in: ["chargeback_evidence_saved", "chargeback_evidence_submitted", "chargeback_won"] } } })) === 3);
  const again = await api("POST", `/api/admin/chargebacks/${w.b.id}`, admin, { disputeId: w.dispute.id, submit: true, fields: d });
  check("a closed dispute can't be changed", again.status === 400);

  // ----- lost -----
  const l = await scenario("lost", u, v.id, m.id);
  await handleChargebackCreated(l.dispute);
  await api("POST", `/api/admin/chargebacks/${l.b.id}`, admin, { disputeId: l.dispute.id, submit: true, fields: { uncategorized_text: "losing_evidence" } });
  const lost = await waitStatus(l.dispute.id, "lost");
  await handleChargebackClosed(lost);
  const lb = await prisma.booking.findUniqueOrThrow({ where: { id: l.b.id } });
  check("webhook (closed, lost): booking counts as refunded and the payout is cancelled", lost.status === "lost" && lb.paymentStatus === "refunded" && lb.payoutStatus === "cancelled" && !!lb.payoutsFrozenAt, `${lost.status}/${lb.paymentStatus}/${lb.payoutStatus}`);

  // ----- page -----
  const cookie = `${cn}=${await encode({ token: { sub: admin.id, role: "admin", sessionVersion: 0, name: admin.name, email: admin.email }, secret, salt: cn })}`;
  const page = await fetch(`${BASE}/admin/chargebacks`, { headers: { Cookie: cookie } });
  const html = (await page.text()).replace(/<!-- -->/g, "");
  check("the admin Chargebacks page loads and lists the booking", page.status === 200 && html.includes("Chargebacks") && html.includes("Chargeback lost"));
} catch (e) { console.log("HARNESS ERROR:", e); check("completed", false, String(e).slice(0, 300)); }
finally {
  await prisma.review.deleteMany({ where: { bookingId: { in: bookingIds } } });
  await prisma.marketplaceTransaction.deleteMany({ where: { bookingId: { in: bookingIds } } });
  await prisma.auditLog.deleteMany({ where: { OR: [{ targetId: { in: bookingIds } }, { actorUserId: { startsWith: TAG } }] } });
  await prisma.booking.deleteMany({ where: { id: { in: bookingIds } } });
  await prisma.musicianProfile.deleteMany({ where: { userId: { startsWith: TAG } } });
  await prisma.venueProfile.deleteMany({ where: { userId: { startsWith: TAG } } });
  await prisma.user.deleteMany({ where: { id: { startsWith: TAG } } });
  console.log(`\n${results.filter(Boolean).length} passed, ${results.filter((r) => !r).length} failed`);
  await prisma.$disconnect(); process.exit(results.includes(false) ? 1 : 0);
}
