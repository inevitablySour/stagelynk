/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * End-to-end check of cancellations, refunds, payouts, chargebacks, trust levels
 * and authenticated holds against Stripe TEST mode.
 *
 * Needs a production build running locally: `npm run build && npx next start -p 3100`
 * (load .env.local first). It creates temporary accounts and bookings, borrows an
 * existing connected account for payout tests, and removes/restores everything
 * afterwards. Refuses to run with live Stripe keys.
 *
 *   env bash -c 'set -a; source .env.local; set +a; npx tsx scripts/test-money-flows.ts'
 */
if (!(process.env.STRIPE_SECRET_KEY ?? "").startsWith("sk_test")) {
  console.error("Refusing to run: this script only runs against Stripe test keys.");
  process.exit(1);
}
import Stripe from "stripe";
import fs from "node:fs";
import { encode } from "next-auth/jwt";
import { prisma } from "../src/lib/db";
import { toMinorUnits } from "../src/lib/stripe";
import { planPayment } from "../src/lib/payment-structures";
import { cancelBooking, SettlementError } from "../src/lib/booking-settlement";
import { releasePayoutForBooking, releaseReserveForBooking, PayoutReleaseError } from "../src/lib/payout-release";
import { chargeBookingBalance } from "../src/lib/balance-charges";
import { handleChargebackCreated, handleChargebackClosed } from "../src/lib/stripe-events";
import { planBookingPayout, loadTrust } from "../src/lib/trust-data";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);
const BASE = "http://localhost:3100";
const TAG = `tmp-money-${Date.now()}`;
const results: { name: string; ok: boolean; detail?: string }[] = [];
const check = (name: string, ok: boolean, detail = "") => { results.push({ name, ok, detail }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  [" + detail + "]" : ""}`); };
const near = (a: number, b: number, eps = 0.011) => Math.abs(a - b) <= eps;
const created = { users: [] as string[], customers: [] as string[], bookings: [] as string[] };

const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET!;
async function jwt(user: { id: string; role: string; email: string }, cookieName: string) {
  return encode({ token: { sub: user.id, role: user.role, sessionVersion: 0, name: "Tmp", email: user.email }, secret, salt: cookieName });
}
let cookieName = "authjs.session-token";
async function api(method: string, path: string, user: { id: string; role: string; email: string }, body?: unknown) {
  const res = await fetch(BASE + path, { method, headers: { "Content-Type": "application/json", Cookie: `${cookieName}=${await jwt(user, cookieName)}` }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, json: await res.json().catch(() => null) as any };
}

async function mkUser(role: "venue" | "musician" | "admin", suffix: string) {
  const id = `${TAG}-${suffix}`; created.users.push(id);
  return prisma.user.create({ data: { id, email: `${id}@example.test`, name: "Tmp", role, termsAcceptedAt: new Date() } });
}

// --- borrow a working Connect account (restored at the end) ---
const donorOrNull = await prisma.musicianProfile.findFirst({ where: { stripeConnectAccountId: { not: null }, stripePayoutsEnabled: true, user: { id: { not: { startsWith: "tmp-" } } } } });
if (!donorOrNull) throw new Error("No connected account available for payout tests");
const donor = donorOrNull;
fs.writeFileSync("/tmp/indiecentral-money-test-donor.json", JSON.stringify({ id: donor.id, acct: donor.stripeConnectAccountId, onboard: donor.stripeOnboardingComplete }));
const ACCT = donor.stripeConnectAccountId!;
await prisma.musicianProfile.update({ where: { id: donor.id }, data: { stripeConnectAccountId: null } });

async function mkPair(suffix: string) {
  const vUser = await mkUser("venue", `v${suffix}`);
  const mUser = await mkUser("musician", `m${suffix}`);
  const customer = await stripe.customers.create({ email: vUser.email, metadata: { tmp: "money-test" } }); created.customers.push(customer.id);
  const pm = await stripe.paymentMethods.attach("pm_card_bypassPending", { customer: customer.id });
  await stripe.customers.update(customer.id, { invoice_settings: { default_payment_method: pm.id } });
  const venue = await prisma.venueProfile.create({ data: { userId: vUser.id, venueName: `Tmp Venue ${suffix}`, stripeCustomerId: customer.id } });
  return { vUser, mUser, customer, pm, venue, musician: null as any };
}
async function giveAccount(pair: any, suffix: string, withAcct: boolean) {
  pair.musician = await prisma.musicianProfile.create({ data: { userId: pair.mUser.id, stageName: `Tmp Creative ${suffix}`, stripeConnectAccountId: withAcct ? ACCT : null, stripePayoutsEnabled: withAcct, stripeOnboardingComplete: withAcct } });
  if (withAcct) await prisma.musicianProfile.update({ where: { id: donor.id }, data: { stripeConnectAccountId: null } });
}

const DAY = 86400000;
const at = (daysAhead: number) => { const d = new Date(Date.now() + daysAhead * DAY); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };

async function mkPaid(pair: any, o: { fee: number; days: number; structure?: "full_sum" | "deposit_balance"; status?: "accepted" | "completed"; method?: string; titleSuffix?: string }) {
  const structure = o.structure ?? "full_sum";
  const plan = planPayment({ structure, fee: o.fee, currency: "EUR", depositPercent: 30, platformFeeRate: 0.05 });
  const fees = plan.first!;
  const pi = await stripe.paymentIntents.create({ amount: toMinorUnits(fees.totalChargeAmount), currency: "eur", customer: pair.customer.id, payment_method: o.method ?? pair.pm.id, confirm: true, off_session: true, automatic_payment_methods: { enabled: true, allow_redirects: "never" } });
  if (pi.status !== "succeeded") throw new Error("test charge failed " + pi.status);
  const booking = await prisma.booking.create({ data: {
    musicianId: pair.musician.id, venueId: pair.venue.id, title: `Money test ${o.titleSuffix ?? ""}`, eventDate: at(o.days), startTime: "20:00", endTime: "23:00",
    fee: o.fee, paymentStructure: structure, depositAmount: structure === "deposit_balance" ? plan.firstChargeFee : 0,
    balanceDueAt: structure === "deposit_balance" ? new Date(Date.now() - DAY) : null,
    platformFeeRate: 0.05, platformFeeAmount: fees.platformFeeAmount, processorFeeEstimate: fees.processorFeeEstimate, totalChargeAmount: fees.totalChargeAmount, netPayoutAmount: fees.artistPayoutAmount,
    status: o.status ?? "accepted", paymentStatus: "paid", payoutStatus: "pending", source: "direct_request",
    stripeCustomerId: pair.customer.id, stripePaymentMethodId: pair.pm.id, stripePaymentIntentId: pi.id,
    payoutReleaseAt: new Date(Date.now() - 1000),
  } });
  created.bookings.push(booking.id);
  const tx = await prisma.marketplaceTransaction.create({ data: { bookingId: booking.id, provider: "stripe", providerPaymentId: pi.id, transactionType: structure === "deposit_balance" ? "deposit" : "full", performanceFee: plan.firstChargeFee, platformFeeRate: 0.05, platformFeeAmount: fees.platformFeeAmount, processorFeeEstimate: fees.processorFeeEstimate, totalChargeAmount: fees.totalChargeAmount, artistPayoutAmount: fees.artistPayoutAmount, status: "paid", paidAt: new Date() } });
  return { booking, tx, pi, fees };
}
const refundedCents = async (piId: string) => (await stripe.refunds.list({ payment_intent: piId })).data.reduce((s, r) => s + r.amount, 0);
const full = (id: string) => prisma.booking.findUniqueOrThrow({ where: { id }, include: { musician: { include: { user: { select: { email: true } } } }, venue: { select: { venueName: true } } } });

try {
  // probe cookie naming for the production server
  const probePair = await mkPair("probe");
  for (const name of ["authjs.session-token", "__Secure-authjs.session-token"]) {
    cookieName = name;
    const r = await api("GET", "/api/bookings", probePair.vUser);
    if (r.status === 200) break;
  }
  console.log("session cookie name:", cookieName);

  const P = await mkPair("a"); await giveAccount(P, "a", true);

  // ===== Cancellation tiers =====
  { const { booking, pi } = await mkPaid(P, { fee: 100, days: 20, titleSuffix: "t1" });
    const r = await cancelBooking({ bookingId: booking.id, by: "venue", actorUserId: P.vUser.id });
    const b = await full(booking.id); const tx = await prisma.marketplaceTransaction.findFirstOrThrow({ where: { bookingId: booking.id } });
    check("client cancels 20 days out: full refund of fee + platform fee (105.00)", r.ratio === 1 && near(r.refundAmount, 105) && (await refundedCents(pi.id)) === 10500, `refund ${r.refundAmount}, stripe ${await refundedCents(pi.id)}c`);
    check("  booking cancelled, refunded, no payout owed", b.status === "cancelled" && b.paymentStatus === "refunded" && b.payoutStatus === "cancelled" && b.refundRatio === 1 && near(b.refundedAmount, 105) && tx.status === "refunded");
    let blocked = false; try { await cancelBooking({ bookingId: booking.id, by: "venue", actorUserId: P.vUser.id }); } catch (e) { blocked = e instanceof SettlementError; }
    check("  cancelling twice is refused", blocked);
  }
  { const { booking, pi } = await mkPaid(P, { fee: 100, days: 10, titleSuffix: "t2" });
    const r = await cancelBooking({ bookingId: booking.id, by: "venue", actorUserId: P.vUser.id });
    const b = await full(booking.id);
    check("client cancels 10 days out: 50% refund (52.50), creator earns 50.00", r.ratio === 0.5 && near(r.refundAmount, 52.5) && near(r.creatorEarns, 50) && (await refundedCents(pi.id)) === 5250, `refund ${r.refundAmount}, creator ${r.creatorEarns}`);
    check("  payout pending with a 7-day hold (new accounts)", b.payoutStatus === "pending" && b.payoutHoldDays === 7 && b.payoutReleaseAt !== null && Math.abs(b.payoutReleaseAt.getTime() - (Date.now() + 7 * DAY)) < 3600_000, `hold ${b.payoutHoldDays}`);
    await prisma.booking.update({ where: { id: booking.id }, data: { payoutReleaseAt: new Date(Date.now() - 1000) } });
    const transfer = await releasePayoutForBooking(await full(booking.id), { event: "payout_released_auto" });
    check("  creator payout after the hold is exactly 50.00", transfer?.amount === 5000, `transfer ${transfer?.amount}`);
  }
  { const { booking, pi } = await mkPaid(P, { fee: 100, days: 3, titleSuffix: "t3" });
    const r = await cancelBooking({ bookingId: booking.id, by: "venue", actorUserId: P.vUser.id });
    const b = await full(booking.id);
    check("client cancels 3 days out: no refund, creator earns 100.00", r.ratio === 0 && r.refundAmount === 0 && near(r.creatorEarns, 100) && (await refundedCents(pi.id)) === 0 && b.paymentStatus === "paid" && b.status === "cancelled");
    await prisma.booking.update({ where: { id: booking.id }, data: { payoutReleaseAt: new Date(Date.now() - 1000) } });
    const transfer = await releasePayoutForBooking(await full(booking.id), { event: "payout_released_auto" });
    check("  creator payout is 100.00", transfer?.amount === 10000, `transfer ${transfer?.amount}`);
  }
  { const { booking, pi } = await mkPaid(P, { fee: 100, days: 3, titleSuffix: "t4" });
    const r = await cancelBooking({ bookingId: booking.id, by: "musician", actorUserId: P.mUser.id });
    const b = await full(booking.id);
    check("creator cancels 3 days out: client refunded in full (105.00), nothing to pay out", r.ratio === 1 && near(r.refundAmount, 105) && (await refundedCents(pi.id)) === 10500 && b.payoutStatus === "cancelled");
  }
  { const { booking, pi } = await mkPaid(P, { fee: 200, days: 20, structure: "deposit_balance", titleSuffix: "t5" });
    const r = await cancelBooking({ bookingId: booking.id, by: "venue", actorUserId: P.vUser.id });
    const bal = await chargeBookingBalance(booking.id);
    check("deposit booking cancelled 20 days out: only the deposit is refunded (63.00 = 60 + 3), balance never charged", near(r.refundAmount, 63) && (await refundedCents(pi.id)) === 6300 && bal.charged === false, `refund ${r.refundAmount}, balance ${JSON.stringify(bal)}`);
  }
  { const pi = await stripe.paymentIntents.create({ amount: 10800, currency: "eur", customer: P.customer.id, payment_method: P.pm.id, confirm: true, off_session: true, capture_method: "manual", automatic_payment_methods: { enabled: true, allow_redirects: "never" } });
    const booking = await prisma.booking.create({ data: { musicianId: P.musician.id, venueId: P.venue.id, title: "Money test hold", eventDate: at(20), startTime: "20:00", endTime: "23:00", fee: 100, status: "pending", paymentStatus: "authorized", stripePaymentIntentId: pi.id, stripeCustomerId: P.customer.id, stripePaymentMethodId: P.pm.id, negotiationStatus: "pending_response" } });
    created.bookings.push(booking.id);
    await cancelBooking({ bookingId: booking.id, by: "venue", actorUserId: P.vUser.id });
    const after = await stripe.paymentIntents.retrieve(pi.id); const b = await full(booking.id);
    check("pending request cancelled: card hold released, nothing charged", after.status === "canceled" && b.status === "cancelled" && b.paymentStatus === "cancelled");
  }
  { // milestones
    const { booking } = await mkPaid(P, { fee: 100, days: 20, titleSuffix: "t7" });
    await prisma.booking.update({ where: { id: booking.id }, data: { paymentStructure: "milestone" } });
    await prisma.bookingMilestone.createMany({ data: [{ bookingId: booking.id, label: "A", amount: 100, order: 0, status: "paid" }, { bookingId: booking.id, label: "B", amount: 100, order: 1, status: "submitted" }] });
    let blocked = false; try { await cancelBooking({ bookingId: booking.id, by: "venue", actorUserId: P.vUser.id }); } catch (e) { blocked = e instanceof SettlementError && e.status === 409; }
    check("milestone booking with submitted work waiting: cancellation refused", blocked);
    await prisma.bookingMilestone.updateMany({ where: { bookingId: booking.id, status: "submitted" }, data: { status: "pending" } });
    const r = await cancelBooking({ bookingId: booking.id, by: "venue", actorUserId: P.vUser.id });
    check("milestone booking cancelled: paid milestones are not refunded", r.refundAmount === 0 && r.reason === "milestone_work_kept");
  }

  // ===== Disputes, payouts and refunds =====
  const venueUser = P.vUser, musicianUser = P.mUser;
  const admin = await mkUser("admin", "admin");
  { // payout refunded partially BEFORE payout: pays only what remains (the old bug failed forever)
    const { booking, pi } = await mkPaid(P, { fee: 100, days: -2, status: "completed", titleSuffix: "t8" });
    const d = await api("POST", `/api/bookings/${booking.id}/disputes`, venueUser, { kind: "refund_request", timing: "post_event", reason: "Money test: partial refund before payout, long enough reason text.", requestedRefundAmount: 52.5 });
    const dispute = d.json?.data;
    const res = dispute ? await api("PATCH", `/api/bookings/${booking.id}/disputes/${dispute.id}`, admin, { action: "resolve", resolution: "resolved_refund_partial", refundAmount: 52.5, resolutionNotes: "Money test" }) : null;
    const tx = await prisma.marketplaceTransaction.findFirstOrThrow({ where: { bookingId: booking.id } });
    check("dispute: partial refund of 52.50 recorded on the charge", d.status === 200 && res?.status === 200 && near(tx.refundedAmount, 52.5) && (await refundedCents(pi.id)) === 5250, `dispute ${d.status}/${JSON.stringify(d.json).slice(0, 120)} resolve ${res?.status}`);
    const transfer = await releasePayoutForBooking(await full(booking.id), { event: "payout_released_auto" });
    check("  payout after the partial refund is 50.00 (not the full 100, and no endless failure)", transfer?.amount === 5000, `transfer ${transfer?.amount}`);
  }
  { // refund AFTER payout: money is pulled back
    const { booking, pi } = await mkPaid(P, { fee: 100, days: -2, status: "completed", titleSuffix: "t9" });
    const transfer = await releasePayoutForBooking(await full(booking.id), { event: "payout_released_auto" });
    const d = await api("POST", `/api/bookings/${booking.id}/disputes`, venueUser, { kind: "refund_request", timing: "post_event", reason: "Money test: partial refund after payout, long enough reason text.", requestedRefundAmount: 52.5 });
    await api("PATCH", `/api/bookings/${booking.id}/disputes/${d.json?.data?.id}`, admin, { action: "resolve", resolution: "resolved_refund_partial", refundAmount: 52.5, resolutionNotes: "Money test" });
    const t = await stripe.transfers.retrieve(transfer!.id);
    const payout = await prisma.payout.findFirstOrThrow({ where: { transaction: { bookingId: booking.id } } });
    check("refund after payout: creator's transfer is pulled back by 50.00", t.amount_reversed === 5000 && near(payout.reversedAmount, 50), `reversed ${t.amount_reversed}c`);
    check("  client refunded 52.50", (await refundedCents(pi.id)) === 5250);
  }
  { // full refund before payout: payout is cancelled
    const { booking } = await mkPaid(P, { fee: 100, days: -2, status: "completed", titleSuffix: "t10" });
    const d = await api("POST", `/api/bookings/${booking.id}/disputes`, venueUser, { kind: "refund_request", timing: "post_event", reason: "Money test: full refund, long enough reason text for validation." });
    await api("PATCH", `/api/bookings/${booking.id}/disputes/${d.json?.data?.id}`, admin, { action: "resolve", resolution: "resolved_refund_full", resolutionNotes: "Money test" });
    const b = await full(booking.id);
    let err = ""; try { await releasePayoutForBooking(b, { event: "payout_released_auto" }); } catch (e) { err = e instanceof PayoutReleaseError ? "refused" : "other:" + e; }
    check("full dispute refund: booking refunded and the payout is cancelled", b.paymentStatus === "refunded" && b.payoutStatus === "cancelled" && err === "refused", `status ${b.paymentStatus}/${b.payoutStatus} ${err}`);
  }

  // ===== Chargebacks =====
  { const cbPm = await stripe.paymentMethods.attach("pm_card_createDispute", { customer: P.customer.id });
    const { booking, pi } = await mkPaid(P, { fee: 100, days: -2, status: "completed", method: cbPm.id, titleSuffix: "cb1" });
    const transfer = await releasePayoutForBooking(await full(booking.id), { event: "payout_released_auto" });
    const chargeId = typeof (await stripe.paymentIntents.retrieve(pi.id)).latest_charge === "string" ? (await stripe.paymentIntents.retrieve(pi.id)).latest_charge as string : "";
    let dispute: Stripe.Dispute | undefined;
    for (let i = 0; i < 20 && !dispute; i++) { await new Promise((r) => setTimeout(r, 2000)); dispute = (await stripe.disputes.list({ charge: chargeId })).data[0]; }
    if (!dispute) check("chargeback created by Stripe test card", false, "no dispute appeared");
    else {
      await handleChargebackCreated(dispute);
      const b1 = await full(booking.id);
      check("chargeback received: booking marked and payouts frozen", b1.chargebackAt !== null && b1.payoutsFrozenAt !== null);
      await handleChargebackClosed({ ...dispute, status: "lost" } as Stripe.Dispute);
      const t = await stripe.transfers.retrieve(transfer!.id); const b2 = await full(booking.id);
      check("chargeback lost: creator's 100.00 payout is reversed and the booking counts as refunded", t.amount_reversed === 10000 && b2.paymentStatus === "refunded", `reversed ${t.amount_reversed}c`);
      const trust = await loadTrust("hirer", P.venue.id);
      check("  the client's trust level drops to New", trust.level === "new");
    }
  }
  { // chargeback before payout freezes it; won chargeback unfreezes
    const { booking, pi } = await mkPaid(P, { fee: 100, days: -2, status: "completed", titleSuffix: "cb2" });
    const fake = { id: "du_test", payment_intent: pi.id, amount: 10800, reason: "fraudulent", status: "needs_response", evidence_details: { due_by: Math.floor(Date.now() / 1000) + 86400 * 7 } } as unknown as Stripe.Dispute;
    await handleChargebackCreated(fake);
    let err = ""; try { await releasePayoutForBooking(await full(booking.id), { event: "payout_released_auto" }); } catch (e) { err = e instanceof PayoutReleaseError ? "refused" : "other:" + e; }
    check("chargeback before payout: the payout is frozen", err === "refused");
    await handleChargebackClosed({ ...fake, status: "won" } as Stripe.Dispute);
    const transfer = await releasePayoutForBooking(await full(booking.id), { event: "payout_released_auto" });
    check("  chargeback won: unfrozen and the payout goes out", transfer?.amount === 10000);
  }

  // ===== Trust levels and reserve =====
  { const Q = await mkPair("q"); await giveAccount(Q, "q", false);
    const mk = (i: number) => prisma.booking.create({ data: { musicianId: Q.musician.id, venueId: Q.venue.id, title: "history", eventDate: new Date(2026, 0, i + 1), startTime: "20:00", endTime: "23:00", fee: 400, status: "completed", paymentStatus: "paid", payoutStatus: "paid" } }).then((b) => { created.bookings.push(b.id); });
    const a = await planBookingPayout({ venueId: Q.venue.id, musicianId: Q.musician.id, fee: 300 }, new Date());
    for (let i = 0; i < 3; i++) await mk(i);
    const b = await planBookingPayout({ venueId: Q.venue.id, musicianId: Q.musician.id, fee: 300 }, new Date());
    for (let i = 3; i < 10; i++) await mk(i);
    const c = await planBookingPayout({ venueId: Q.venue.id, musicianId: Q.musician.id, fee: 300 }, new Date());
    const big = await planBookingPayout({ venueId: Q.venue.id, musicianId: Q.musician.id, fee: 3000 }, new Date());
    check("trust: no history = new, 7-day hold", a.level === "new" && a.holdDays === 7);
    check("trust: 3 clean bookings on both sides = building, 3-day hold", b.level === "building" && b.holdDays === 3);
    check("trust: 10 clean bookings, 4000 volume = trusted, 1-day hold, no reserve even for large bookings", c.level === "trusted" && c.holdDays === 1 && big.reserveShare === 0);
  }
  { const { booking } = await mkPaid(P, { fee: 1500, days: -2, status: "completed", titleSuffix: "reserve" });
    await prisma.booking.update({ where: { id: booking.id }, data: { payoutReserveAmount: 300, payoutReserveReleaseAt: new Date(Date.now() - 1000) } });
    const first = await releasePayoutForBooking(await full(booking.id), { event: "payout_released_auto" });
    const second = (await releaseReserveForBooking(await full(booking.id)))?.[0];
    const b = await full(booking.id);
    check("large booking: 80% (1200.00) paid first, the 20% reserve (300.00) released later", first?.amount === 120000 && second?.amount === 30000 && b.payoutReserveReleasedAt !== null, `first ${first?.amount}, reserve ${second?.amount}`);
  }

  // ===== 3D Secure holds through the real routes =====
  { const mkHold = async (fee: number) => {
      const plan = planPayment({ structure: "full_sum", fee, currency: "EUR", platformFeeRate: 0.05 }); const f = plan.first!;
      const pi = await stripe.paymentIntents.create({ amount: toMinorUnits(f.totalChargeAmount), currency: "eur", customer: P.customer.id, payment_method: P.pm.id, confirm: true, off_session: true, capture_method: "manual", automatic_payment_methods: { enabled: true, allow_redirects: "never" } });
      const booking = await prisma.booking.create({ data: { musicianId: P.musician.id, venueId: P.venue.id, title: "Hold test", eventDate: at(30), startTime: "20:00", endTime: "23:00", fee, platformFeeRate: 0.05, platformFeeAmount: f.platformFeeAmount, processorFeeEstimate: f.processorFeeEstimate, totalChargeAmount: f.totalChargeAmount, netPayoutAmount: f.artistPayoutAmount, status: "pending", paymentStatus: "authorized", source: "direct_request", stripeCustomerId: P.customer.id, stripePaymentMethodId: P.pm.id, stripePaymentIntentId: pi.id, negotiationStatus: "pending_response", proposedFee: fee, responseDeadline: new Date(Date.now() + 2 * DAY) } });
      created.bookings.push(booking.id); return { booking, pi, f };
    };
    { const { booking, pi } = await mkHold(100);
      const r = await api("PATCH", `/api/bookings/${booking.id}`, musicianUser, { action: "accept" });
      const after = await stripe.paymentIntents.retrieve(pi.id);
      check("accept: the authenticated hold itself is captured in full (no new unauthenticated charge)", r.status === 200 && after.status === "succeeded" && after.id === pi.id && (await full(booking.id)).stripePaymentIntentId === pi.id, `${r.status} ${JSON.stringify(r.json).slice(0, 120)}`);
      const b = await full(booking.id);
      check("  booking confirmed and paid", b.status === "accepted" && b.paymentStatus === "paid");
    }
    { const { booking, pi } = await mkHold(100);
      await api("PATCH", `/api/bookings/${booking.id}`, musicianUser, { action: "counter", counterFee: 80 });
      const r = await api("PATCH", `/api/bookings/${booking.id}`, venueUser, { action: "accept-counter" });
      const after = await stripe.paymentIntents.retrieve(pi.id);
      const expected = toMinorUnits(planPayment({ structure: "full_sum", fee: 80, currency: "EUR", platformFeeRate: 0.05 }).first!.totalChargeAmount);
      check("lower counter-offer accepted: only the lower amount is captured from the same hold", r.status === 200 && after.amount_received === expected, `received ${after.amount_received}c expected ${expected}c`);
    }
    { const { booking } = await mkHold(100);
      await api("PATCH", `/api/bookings/${booking.id}`, musicianUser, { action: "counter", counterFee: 150 });
      const r = await api("PATCH", `/api/bookings/${booking.id}`, venueUser, { action: "accept-counter" });
      check("higher counter-offer: the client must authenticate a new hold with their bank first", r.status === 402 && r.json?.requiresAuthentication === true && typeof r.json?.clientSecret === "string" && (await full(booking.id)).status === "pending", `${r.status} ${JSON.stringify(r.json).slice(0, 140)}`);
    }
    { const { booking, pi } = await mkHold(100);
      await stripe.paymentIntents.cancel(pi.id);
      const r = await api("PATCH", `/api/bookings/${booking.id}`, musicianUser, { action: "accept" });
      check("artist cannot accept once the client's authorisation has expired", r.status === 409, `${r.status}`);
    }
  }
  { // booking request: step 1 returns a client secret, no booking yet
    const body = { musicianId: P.musician.id, eventDate: at(30).toISOString().slice(0, 10), startTime: "20:00", endTime: "23:00", fee: 100, paymentMethodId: P.pm.id, venueAddress: "Test hall" };
    const before = await prisma.booking.count({ where: { venueId: P.venue.id } });
    const s1 = await api("POST", "/api/bookings", venueUser, body);
    const mid = await prisma.booking.count({ where: { venueId: P.venue.id } });
    check("booking request step 1: returns a client secret to authenticate, creates no booking yet", s1.status === 200 && s1.json?.requiresAuthentication === true && mid === before, `${s1.status} ${JSON.stringify(s1.json).slice(0, 120)}`);
    // Simulate the client having completed authentication: a hold with the right amount and details, ready to capture.
    if (s1.json?.paymentIntentId) {
      await stripe.paymentIntents.cancel(s1.json.paymentIntentId).catch(() => {});
      const amount = toMinorUnits(planPayment({ structure: "full_sum", fee: 100, currency: "EUR", platformFeeRate: 0.05 }).first!.totalChargeAmount);
      const pi = await stripe.paymentIntents.create({ amount, currency: "eur", customer: P.customer.id, payment_method: P.pm.id, confirm: true, off_session: true, capture_method: "manual", automatic_payment_methods: { enabled: true, allow_redirects: "never" }, metadata: { kind: "booking_hold", userId: venueUser.id, musicianId: P.musician.id, venueId: P.venue.id } });
      const s2 = await api("POST", "/api/bookings", venueUser, { ...body, paymentIntentId: pi.id });
      if (s2.json?.data?.id) created.bookings.push(s2.json.data.id);
      check("  step 2 with the authenticated hold creates the booking (authorized, same payment)", s2.status === 201 && s2.json?.data?.stripePaymentIntentId === pi.id && s2.json?.data?.paymentStatus === "authorized", `${s2.status} ${JSON.stringify(s2.json).slice(0, 140)}`);
      if (s2.status === 201) {
        const replay = await api("POST", "/api/bookings", venueUser, { ...body, paymentIntentId: pi.id });
        check("  the same authenticated payment cannot be reused for a second booking", replay.status === 400);
      }
    }
    // A card that needs 3D Secure really is sent to the bank's challenge.
    const tds = await stripe.paymentMethods.attach("pm_card_threeDSecure2Required", { customer: P.customer.id });
    const s3 = await api("POST", "/api/bookings", venueUser, { ...body, paymentMethodId: tds.id });
    const challenged = s3.json?.paymentIntentId ? await stripe.paymentIntents.confirm(s3.json.paymentIntentId, { payment_method: tds.id }).catch((e) => e) : null;
    check("  a card that needs 3D Secure is sent to the bank's challenge before the hold is placed", s3.json?.requiresAuthentication === true && challenged?.status === "requires_action", `${challenged?.status ?? challenged?.message}`);
    if (s3.json?.paymentIntentId) await stripe.paymentIntents.cancel(s3.json.paymentIntentId).catch(() => {});
    const tamper = await stripe.paymentIntents.create({ amount: 500, currency: "eur", customer: P.customer.id, payment_method: P.pm.id, confirm: true, off_session: true, capture_method: "manual", automatic_payment_methods: { enabled: true, allow_redirects: "never" }, metadata: { kind: "booking_hold", userId: venueUser.id, musicianId: P.musician.id, venueId: P.venue.id } });
    const t = await api("POST", "/api/bookings", venueUser, { ...body, paymentIntentId: tamper.id });
    check("  a hold for the wrong amount is rejected", t.status === 400, `${t.status}`);
    await stripe.paymentIntents.cancel(tamper.id).catch(() => {});
  }
} catch (error) {
  console.log("HARNESS ERROR:", error);
  check("harness ran to completion", false, String(error).slice(0, 200));
} finally {
  // restore the borrowed Connect account and remove everything created
  await prisma.musicianProfile.updateMany({ where: { user: { id: { startsWith: TAG } } }, data: { stripeConnectAccountId: null } });
  await prisma.musicianProfile.update({ where: { id: donor.id }, data: { stripeConnectAccountId: ACCT } });
  const bookings = await prisma.booking.findMany({ where: { OR: [{ venue: { userId: { startsWith: TAG } } }, { musician: { userId: { startsWith: TAG } } }] }, select: { id: true } });
  await prisma.bookingDispute.deleteMany({ where: { bookingId: { in: bookings.map((b) => b.id) } } });
  await prisma.booking.deleteMany({ where: { id: { in: bookings.map((b) => b.id) } } });
  await prisma.musicianProfile.deleteMany({ where: { userId: { startsWith: TAG } } });
  await prisma.venueProfile.deleteMany({ where: { userId: { startsWith: TAG } } });
  await prisma.auditLog.deleteMany({ where: { actorUserId: { startsWith: TAG } } }).catch(() => {});
  await prisma.user.deleteMany({ where: { id: { startsWith: TAG } } });
  for (const c of created.customers) await stripe.customers.del(c).catch(() => {});
  const restored = await prisma.musicianProfile.findUnique({ where: { id: donor.id }, select: { stripeConnectAccountId: true } });
  console.log("\nConnect account restored:", restored?.stripeConnectAccountId === ACCT, "| temp users left:", await prisma.user.count({ where: { id: { startsWith: "tmp-money" } } }));
  console.log(`\n${results.filter((r) => r.ok).length} passed, ${results.filter((r) => !r.ok).length} failed`);
  await prisma.$disconnect(); process.exit(results.some((r) => !r.ok) ? 1 : 0);
}
