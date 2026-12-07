/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * End-to-end check of prepaid milestones, late fees, extensions, waivers, strikes,
 * the reliability score and the admin strike route, against Stripe TEST mode.
 * Needs `npm run build && npx next start -p 3100` first.
 *
 *   env bash -c 'set -a; source .env.local; set +a; THREEDS_HELPER=/path/to/threeds.mjs npx tsx scripts/test-milestone-flows.mts'
 * (the helper opens Stripe.js in a browser and completes the test 3D Secure challenge)
 */
if (!process.env.THREEDS_HELPER) { console.error("Set THREEDS_HELPER to the Playwright 3DS helper."); process.exit(1); }
if (!(process.env.STRIPE_SECRET_KEY ?? "").startsWith("sk_test")) { console.error("Refusing to run: Stripe test keys only."); process.exit(1); }
import Stripe from "stripe";
import { encode } from "next-auth/jwt";
import { prisma } from "../src/lib/db";
import { toMinorUnits } from "../src/lib/stripe";
import { planPayment } from "../src/lib/payment-structures";
import { sweepLateness } from "../src/lib/late-settlement";
import { releaseDueMilestonePayouts } from "../src/lib/milestones";
import { getReliability } from "../src/lib/reliability";
import { calculateMarketplaceFees } from "../src/lib/marketplace-fees";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);
const BASE = "http://localhost:3100";
const TAG = `tmp-mile-${Date.now()}`;
const results: { ok: boolean }[] = [];
const check = (name: string, ok: boolean, detail = "") => { results.push({ ok }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  [" + detail + "]" : ""}`); };
const near = (a: number, b: number, eps = 0.011) => Math.abs(a - b) <= eps;
const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET!;
const cookieName = "authjs.session-token";
type U = { id: string; role: string; email: string };
async function api(method: string, path: string, user: U, body?: unknown) {
  const token = await encode({ token: { sub: user.id, role: user.role, sessionVersion: 0, name: "Tmp", email: user.email }, secret, salt: cookieName });
  const res = await fetch(BASE + path, { method, headers: { "Content-Type": "application/json", Cookie: `${cookieName}=${token}` }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, json: await res.json().catch(() => null) as any };
}
const users: string[] = []; const customers: string[] = [];
async function mkUser(role: "venue" | "musician" | "admin", suffix: string) {
  const id = `${TAG}-${suffix}`; users.push(id);
  return prisma.user.create({ data: { id, email: `${id}@example.test`, name: "Tmp", role, termsAcceptedAt: new Date() } });
}
const DAY = 86400000, HOUR = 3600000;
async function mkPair(suffix: string) {
  const vUser = await mkUser("venue", `v${suffix}`); const mUser = await mkUser("musician", `m${suffix}`);
  const customer = await stripe.customers.create({ email: vUser.email, metadata: { tmp: "project-test" } }); customers.push(customer.id);
  const pm = await stripe.paymentMethods.attach("pm_card_bypassPending", { customer: customer.id });
  const venue = await prisma.venueProfile.create({ data: { userId: vUser.id, venueName: `Tmp Venue ${suffix}`, stripeCustomerId: customer.id } });
  const musician = await prisma.musicianProfile.create({ data: { userId: mUser.id, stageName: `Tmp Creative ${suffix}` } });
  return { vUser, mUser, venue, musician, customer, pm };
}
/** A paid single-sum project: accepted `acceptedHoursAgo` hours ago, due `dueInDays` from now. */
async function mkProject(P: any, o: { fee?: number; acceptedHoursAgo: number; dueInDays: number }) {
  const fee = o.fee ?? 100;
  const fees = planPayment({ structure: "full_sum", fee, currency: "EUR", platformFeeRate: 0.05 }).first!;
  const pi = await stripe.paymentIntents.create({ amount: toMinorUnits(fees.totalChargeAmount), currency: "eur", customer: P.customer.id, payment_method: P.pm.id, confirm: true, off_session: true, automatic_payment_methods: { enabled: true, allow_redirects: "never" } });
  const due = new Date(Date.now() + o.dueInDays * DAY);
  const booking = await prisma.booking.create({ data: {
    musicianId: P.musician.id, venueId: P.venue.id, title: "Project test", eventType: "Project", eventDate: due, dueDate: due, startTime: "00:00", endTime: "00:00",
    fee, platformFeeRate: 0.05, platformFeeAmount: fees.platformFeeAmount, processorFeeEstimate: fees.processorFeeEstimate, totalChargeAmount: fees.totalChargeAmount, netPayoutAmount: fees.artistPayoutAmount,
    status: "accepted", paymentStatus: "paid", payoutStatus: "pending", source: "project_application",
    stripeCustomerId: P.customer.id, stripePaymentMethodId: P.pm.id, stripePaymentIntentId: pi.id, createdAt: new Date(Date.now() - o.acceptedHoursAgo * HOUR),
  } });
  await prisma.marketplaceTransaction.create({ data: { bookingId: booking.id, provider: "stripe", providerPaymentId: pi.id, transactionType: "full", performanceFee: fee, platformFeeRate: 0.05, platformFeeAmount: fees.platformFeeAmount, processorFeeEstimate: fees.processorFeeEstimate, totalChargeAmount: fees.totalChargeAmount, artistPayoutAmount: fees.artistPayoutAmount, status: "paid", paidAt: new Date() } });
  return { booking, pi };
}
const refundedCents = async (piId: string) => (await stripe.refunds.list({ payment_intent: piId })).data.reduce((s, r) => s + r.amount, 0);
const get = (id: string) => prisma.booking.findUniqueOrThrow({ where: { id } });


/** A milestone booking with unfunded milestones, due `dueInDays[i]` days from now. */
async function mkMilestones(P: any, amounts: number[], dueInDays: number[], createdHoursAgo = 1) {
  const fee = amounts.reduce((a, b) => a + b, 0);
  const last = new Date(Date.now() + dueInDays[dueInDays.length - 1] * DAY);
  const booking = await prisma.booking.create({ data: {
    musicianId: P.musician.id, venueId: P.venue.id, title: "Milestone test", eventType: "Project", eventDate: last, dueDate: last, startTime: "00:00", endTime: "00:00",
    fee, paymentStructure: "milestone", platformFeeRate: 0.05, status: "accepted", paymentStatus: "authorized", source: "project_application",
    stripeCustomerId: P.customer.id, stripePaymentMethodId: P.pmVisa.id, createdAt: new Date(Date.now() - createdHoursAgo * HOUR),
  } });
  await prisma.bookingMilestone.createMany({ data: amounts.map((amount, order) => ({ bookingId: booking.id, label: `M${order + 1}`, amount, order, dueDate: new Date(Date.now() + dueInDays[order] * DAY), fundingDueAt: order === 0 ? new Date(Date.now() + 3 * DAY) : null })) });
  const ms = await prisma.bookingMilestone.findMany({ where: { bookingId: booking.id }, orderBy: { order: "asc" } });
  return { booking, ms };
}
const mp = (bid: string, mid: string, user: U, body: unknown) => api("PATCH", `/api/bookings/${bid}/milestones/${mid}`, user, body);
import { execFileSync } from "node:child_process";
/** The client's bank approves the payment (3D Secure) in a real browser, as it would for a customer. */
async function authenticate(clientSecret: string) {
  const out = execFileSync("node", [process.env.THREEDS_HELPER!, clientSecret, process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY!], { encoding: "utf8", timeout: 60000 });
  if (!out.includes("succeeded")) console.log("3DS helper:", out.trim());
}
/** Fund a milestone the way the browser does: create, authenticate, confirm. */
async function fund(P: any, bid: string, mid: string) {
  const first = await mp(bid, mid, P.vUser, { action: "fund" });
  if (first.status !== 402 || !first.json?.paymentIntentId) return first;
  await authenticate(first.json.clientSecret);
  return mp(bid, mid, P.vUser, { action: "fund", paymentIntentId: first.json.paymentIntentId });
}
const ms = (id: string) => prisma.bookingMilestone.findUniqueOrThrow({ where: { id } });
const piCount = (cust: string) => stripe.paymentIntents.list({ customer: cust, limit: 100 }).then((l) => l.data.length);

const donor = await prisma.musicianProfile.findFirstOrThrow({ where: { stripeConnectAccountId: { not: null }, stripePayoutsEnabled: true, user: { id: { not: { startsWith: "tmp-" } } } } });
const ACCT = donor.stripeConnectAccountId!;
await prisma.musicianProfile.update({ where: { id: donor.id }, data: { stripeConnectAccountId: null } });

try {
  const P: any = await mkPair("a");
  P.pmVisa = await stripe.paymentMethods.attach("pm_card_visa", { customer: P.customer.id });
  const admin = await mkUser("admin", "admin");
  await prisma.musicianProfile.update({ where: { id: P.musician.id }, data: { stripeConnectAccountId: ACCT, stripePayoutsEnabled: true, stripeOnboardingComplete: true } });

  // ===== prepaid funding, in order =====
  const { booking, ms: [m1, m2] } = await mkMilestones(P, [60, 40], [7, 14]);
  check("creator can't submit a milestone nobody has funded", (await mp(booking.id, m1.id, P.mUser, { action: "submit" })).status === 409);
  check("client can't fund milestone 2 before milestone 1 is done", (await mp(booking.id, m2.id, P.vUser, { action: "fund" })).status === 409);
  check("creator can't fund", (await mp(booking.id, m1.id, P.mUser, { action: "fund" })).status === 403);
  const first = await mp(booking.id, m1.id, P.vUser, { action: "fund" });
  check("funding asks the bank to approve (3D Secure) first", first.status === 402 && first.json.requiresAuthentication === true && !!first.json.clientSecret && near(first.json.amount, calculateMarketplaceFees(60, { currency: "EUR", platformFeeRate: 0.05 }).totalChargeAmount));
  check("  nothing is recorded before the payment is confirmed", (await ms(m1.id)).status === "pending");
  check("  an unconfirmed payment can't be used to fund", (await mp(booking.id, m1.id, P.vUser, { action: "fund", paymentIntentId: first.json.paymentIntentId })).status === 400);
  await authenticate(first.json.clientSecret);
  const f1 = await mp(booking.id, m1.id, P.vUser, { action: "fund", paymentIntentId: first.json.paymentIntentId });
  { const pi = await stripe.paymentIntents.retrieve(first.json.paymentIntentId); void ("DEBUG", f1.status, JSON.stringify(f1.json), pi.status, pi.payment_method, P.pmVisa.id, pi.last_payment_error?.message); }
  const tx1 = await prisma.marketplaceTransaction.findMany({ where: { bookingId: booking.id } });
  check("milestone 1 funded: status funded, one transaction of the right size", f1.status === 200 && (await ms(m1.id)).status === "funded" && tx1.length === 1 && tx1[0].transactionType === "milestone" && near(tx1[0].performanceFee, 60) && (await ms(m1.id)).stripePaymentIntentId === first.json.paymentIntentId);
  check("  the same payment can't fund twice", (await mp(booking.id, m2.id, P.vUser, { action: "fund", paymentIntentId: first.json.paymentIntentId })).status >= 400);
  check("  milestone 2 still can't be funded", (await mp(booking.id, m2.id, P.vUser, { action: "fund" })).status === 409);
  check("client can't submit", (await mp(booking.id, m1.id, P.vUser, { action: "submit" })).status === 403);
  check("creator submits the funded milestone", (await mp(booking.id, m1.id, P.mUser, { action: "submit" })).status === 200 && (await ms(m1.id)).status === "submitted");
  check("creator can't approve their own work", (await mp(booking.id, m1.id, P.mUser, { action: "approve" })).status === 403);
  const before = await piCount(P.customer.id);
  const ap = await mp(booking.id, m1.id, P.vUser, { action: "approve" });
  const a1 = await ms(m1.id); const a2 = await ms(m2.id);
  check("client approves: no new charge, payout scheduled after a hold, next milestone gets a funding deadline", ap.status === 200 && (await piCount(P.customer.id)) === before && a1.status === "approved" && !!a1.payoutReleaseAt && a1.payoutReleaseAt.getTime() > Date.now() && !!a2.fundingDueAt && ap.json.data.nextMilestoneId === m2.id, `${a1.payoutReleaseAt?.toISOString()}`);
  check("  approving twice is refused", (await mp(booking.id, m1.id, P.vUser, { action: "approve" })).status === 409);
  check("  nothing is paid to the creator before the hold ends", (await releaseDueMilestonePayouts()) === 0 && (await ms(m1.id)).status === "approved");
  await prisma.bookingMilestone.update({ where: { id: m1.id }, data: { payoutReleaseAt: new Date(Date.now() - HOUR) } });
  const rel = await releaseDueMilestonePayouts();
  const paid1 = await ms(m1.id); const payout = await prisma.payout.findFirst({ where: { transactionId: tx1[0].id } });
  const transfer = payout ? await stripe.transfers.retrieve(payout.providerPayoutId!) : null;
  check("after the hold, the creator is paid exactly milestone 1 (60.00) by transfer", rel >= 1 && paid1.status === "paid" && transfer?.amount === 6000 && transfer.destination === ACCT, `${transfer?.amount}`);
  check("  paying again does nothing", (await releaseDueMilestonePayouts()) === 0);

  // ===== milestone 2: on time, then the booking completes =====
  const f2 = await fund(P, booking.id, m2.id);
  check("milestone 2 funds after milestone 1 is approved", f2.status === 200 && (await ms(m2.id)).status === "funded");
  await mp(booking.id, m2.id, P.mUser, { action: "submit" });
  const ap2 = await mp(booking.id, m2.id, P.vUser, { action: "approve" });
  const done = await get(booking.id);
  check("approving the last milestone completes the booking; on time means no late fee", ap2.status === 200 && done.status === "completed" && (await ms(m2.id)).lateFeePercent === 0 && ap2.json.data.nextMilestoneId === null);

  // ===== late milestone: fee returned to the client =====
  { const L = await mkMilestones(P, [100, 100], [10, 20], 24 * 20);
    // Milestone 1 was due 10 days after a booking made ~20 days ago: set it 4 days in the past, 10 days long => window 5 days.
    const due = new Date(Date.now() - 4 * DAY);
    await prisma.bookingMilestone.update({ where: { id: L.ms[0].id }, data: { dueDate: due } });
    await prisma.booking.update({ where: { id: L.booking.id }, data: { createdAt: new Date(due.getTime() - 10 * DAY) } });
    await fund(P, L.booking.id, L.ms[0].id);
    await prisma.bookingMilestone.update({ where: { id: L.ms[0].id }, data: { fundedAt: new Date(due.getTime() - 10 * DAY) } });
    await mp(L.booking.id, L.ms[0].id, P.mUser, { action: "submit" });
    const r = await mp(L.booking.id, L.ms[0].id, P.vUser, { action: "approve" });
    const t = await prisma.marketplaceTransaction.findFirstOrThrow({ where: { bookingId: L.booking.id } });
    const stripeRefund = await refundedCents(t.providerPaymentId!);
    const lm = await ms(L.ms[0].id);
    check("a milestone 4 days late (5-day window) gets a 16% fee refunded to the client", r.status === 200 && near(lm.lateFeePercent, 0.16, 0.001) && lm.lateDays === 4 && stripeRefund > 0 && near(t.refundedAmount, stripeRefund / 100), `${lm.lateFeePercent} ${lm.lateDays}d refund ${stripeRefund}c`);
    console.log("DEBUG late", JSON.stringify({ lm, t: { pf: t.performanceFee, pl: t.platformFeeAmount, tot: t.totalChargeAmount, ref: t.refundedAmount }, stripeRefund }));
    const expected = Math.round(0.16 * 105 * 100) / 100;
    check("  the refund is 16% of what the client paid (105.00 -> 16.80)", near(stripeRefund / 100, expected, 0.02), `${stripeRefund}c`);

    // waiver for stage 1 removes the fee
    const W = await mkMilestones(P, [100, 100], [10, 20], 24 * 20);
    const wdue = new Date(Date.now() - 4 * DAY);
    await prisma.bookingMilestone.update({ where: { id: W.ms[0].id }, data: { dueDate: wdue } });
    await prisma.booking.update({ where: { id: W.booking.id }, data: { createdAt: new Date(wdue.getTime() - 10 * DAY) } });
    await fund(P, W.booking.id, W.ms[0].id);
    await prisma.bookingMilestone.update({ where: { id: W.ms[0].id }, data: { fundedAt: new Date(wdue.getTime() - 10 * DAY) } });
    check("creator can't waive their own late fee", (await mp(W.booking.id, W.ms[0].id, P.mUser, { action: "waive", stage: 1 })).status === 403);
    check("client waives the first-stage late fee", (await mp(W.booking.id, W.ms[0].id, P.vUser, { action: "waive", stage: 1 })).status === 200);
    await mp(W.booking.id, W.ms[0].id, P.mUser, { action: "submit" });
    await mp(W.booking.id, W.ms[0].id, P.vUser, { action: "approve" });
    const wm = await ms(W.ms[0].id);
    console.log("DEBUG waived", JSON.stringify(wm));
    check("  a waived milestone has no fee (still recorded as 4 days late)", wm.lateFeePercent === 0 && wm.lateDays === 4);
  }

  // ===== extensions =====
  { const E = await mkMilestones(P, [100, 100], [3, 20], 1);
    await fund(P, E.booking.id, E.ms[0].id);
    const m = E.ms[0];
    check("extension request needs a date after the current one", (await mp(E.booking.id, m.id, P.mUser, { action: "request-extension", newDate: new Date(Date.now() - DAY).toISOString(), reason: "Need more time please" })).status === 400);
    check("client can't ask for extra time", (await mp(E.booking.id, m.id, P.vUser, { action: "request-extension", newDate: new Date(Date.now() + 5 * DAY).toISOString(), reason: "Need more time please" })).status === 403);
    const askDate = new Date(Date.now() + 5 * DAY);
    const rq = await mp(E.booking.id, m.id, P.mUser, { action: "request-extension", newDate: askDate.toISOString(), reason: "Waiting on the stems" });
    if (rq.status !== 200) console.log("DEBUG ext", rq.status, JSON.stringify(rq.json));
    check("creator asks for more time", rq.status === 200 && (await prisma.bookingExtension.count({ where: { bookingId: E.booking.id, status: "pending" } })) === 1);
    check("  can't have two requests open", (await mp(E.booking.id, m.id, P.mUser, { action: "request-extension", newDate: new Date(Date.now() + 6 * DAY).toISOString(), reason: "Another request" })).status === 400);
    const ext = await prisma.bookingExtension.findFirstOrThrow({ where: { bookingId: E.booking.id } });
    check("creator can't answer their own request", (await mp(E.booking.id, m.id, P.mUser, { action: "decide-extension", extensionId: ext.id, decision: "accept" })).status === 403);
    check("client accepts and waives the late fee for that stage", (await mp(E.booking.id, m.id, P.vUser, { action: "decide-extension", extensionId: ext.id, decision: "accept", waiveFee: true })).status === 200 && (await prisma.lateFeeWaiver.count({ where: { bookingId: E.booking.id, milestoneId: m.id, stage: 1 } })) === 1);
    check("  can't answer twice", (await mp(E.booking.id, m.id, P.vUser, { action: "decide-extension", extensionId: ext.id, decision: "decline" })).status === 409);
    const rq2 = await mp(E.booking.id, m.id, P.mUser, { action: "request-extension", newDate: new Date(Date.now() + 7 * DAY).toISOString(), reason: "Still waiting, sorry" });
    check("a second request is allowed", rq2.status === 200);
    const ext2 = await prisma.bookingExtension.findFirstOrThrow({ where: { bookingId: E.booking.id, round: 2 } });
    await mp(E.booking.id, m.id, P.vUser, { action: "decide-extension", extensionId: ext2.id, decision: "accept" });
    check("  but not a third", (await mp(E.booking.id, m.id, P.mUser, { action: "request-extension", newDate: new Date(Date.now() + 9 * DAY).toISOString(), reason: "One more time please" })).status === 400);
    // unanswered requests lapse after 3 days
    const U = await mkMilestones(P, [100, 100], [3, 20], 1);
    await fund(P, U.booking.id, U.ms[0].id);
    await mp(U.booking.id, U.ms[0].id, P.mUser, { action: "request-extension", newDate: new Date(Date.now() + 5 * DAY).toISOString(), reason: "Need a little more" });
    await prisma.bookingExtension.updateMany({ where: { bookingId: U.booking.id }, data: { createdAt: new Date(Date.now() - 4 * DAY) } });
    const sw = await sweepLateness();
    check("an extension request left unanswered for 3 days is declined by the sweep", sw.declinedExtensions >= 1 && (await prisma.bookingExtension.findFirstOrThrow({ where: { bookingId: U.booking.id } })).status === "declined");
  }

  // ===== single-payment project: late fee at approval =====
  { const { booking: pb, pi } = await mkProject(P, { acceptedHoursAgo: 24 * 10, dueInDays: -2 });
    // 10 days long project, due 2 days ago => window 5 days, 2 whole days late => 8%
    await prisma.booking.update({ where: { id: pb.id }, data: { dueDate: new Date(Date.now() - 2 * DAY), eventDate: new Date(Date.now() - 2 * DAY), createdAt: new Date(Date.now() - 12 * DAY) } });
    const prev = await api("GET", "/api/bookings", P.vUser);
    void prev;
    await api("PATCH", `/api/bookings/${pb.id}`, P.mUser, { action: "deliver", deliveryNote: "here are the files" });
    const a = await api("PATCH", `/api/bookings/${pb.id}`, P.vUser, { action: "approve-delivery" });
    const done2 = await get(pb.id);
    check("a project 2 days late (10-day project, 5-day window) gets an 8% fee refunded", a.status === 200 && done2.lateDays === 2 && near(done2.lateFeePercent, 0.2 * (2 / 5), 0.001) && (await refundedCents(pi.id)) > 0, `${done2.lateFeePercent} refund ${await refundedCents(pi.id)}c`);
    check("  the booking still completes and payout is scheduled", done2.status === "completed" && !!done2.payoutReleaseAt);
  }

  // ===== extension on a single project =====
  { const { booking: pb } = await mkProject(P, { acceptedHoursAgo: 24 * 5, dueInDays: 5 });
    const r = await api("PATCH", `/api/bookings/${pb.id}`, P.mUser, { action: "request-extension", newDate: new Date(Date.now() + 8 * DAY).toISOString(), reason: "Client feedback took long" });
    const ext = await prisma.bookingExtension.findFirstOrThrow({ where: { bookingId: pb.id } });
    const d = await api("PATCH", `/api/bookings/${pb.id}`, P.vUser, { action: "decide-extension", extensionId: ext.id, decision: "accept" });
    check("projects: creator asks, client accepts more time", r.status === 200 && d.status === 200 && (await prisma.bookingExtension.findFirstOrThrow({ where: { id: ext.id } })).status === "accepted");
  }

  // ===== final lateness: refund, cancel, strike, pause =====
  const strikeIds: string[] = [];
  for (let i = 0; i < 3; i++) {
    const { booking: pb, pi } = await mkProject(P, { acceptedHoursAgo: 24 * 30, dueInDays: -20 });
    // 10-day project due 20 days ago => window 5 days; final date (d2 = due + 10d) passed 10 days ago.
    await prisma.booking.update({ where: { id: pb.id }, data: { dueDate: new Date(Date.now() - 20 * DAY), eventDate: new Date(Date.now() - 20 * DAY), createdAt: new Date(Date.now() - 30 * DAY) } });
    const sw = await sweepLateness();
    const b = await get(pb.id);
    const strikes = await prisma.creatorStrike.findMany({ where: { bookingId: pb.id } });
    check(`strike ${i + 1}: missing the final date cancels the project, refunds the client in full (105.00) and adds a strike`, sw.settled.includes(pb.id) && b.status === "cancelled" && (await refundedCents(pi.id)) === 10500 && strikes.length === 1, `${b.status} ${await refundedCents(pi.id)}c`);
    strikeIds.push(...strikes.map((s) => s.id));
  }
  const prof = await prisma.musicianProfile.findUniqueOrThrow({ where: { id: P.musician.id } });
  check("three active strikes pause the account", !!prof.strikePausedAt);
  const { booking: req } = await mkProject(P, { acceptedHoursAgo: 1, dueInDays: 5 });
  void req;
  const pending = await prisma.booking.create({ data: { musicianId: P.musician.id, venueId: P.venue.id, title: "Direct", eventType: "Gig", eventDate: new Date(Date.now() + 20 * DAY), startTime: "20:00", endTime: "22:00", fee: 100, status: "pending", negotiationStatus: "pending_response", paymentStatus: "authorized", source: "direct_request", responseDeadline: new Date(Date.now() + DAY) } });
  const acc = await api("PATCH", `/api/bookings/${pending.id}`, P.mUser, { action: "accept" });
  check("a paused creative can't accept new bookings", acc.status === 403, `${acc.status} ${acc.json?.message}`);
  check("admin list shows the paused creative with 3 strikes", (await api("GET", "/api/admin/strikes", admin)).json?.data?.some((c: any) => c.id === P.musician.id && c.strikes.length === 3));
  check("non-admins can't use the admin route", (await api("GET", "/api/admin/strikes", P.vUser)).status >= 400 && (await api("PATCH", "/api/admin/strikes", P.mUser, { action: "clear-pause", musicianId: P.musician.id })).status >= 400);
  const rm = await api("PATCH", "/api/admin/strikes", admin, { action: "remove-strike", strikeId: strikeIds[0] });
  check("admin removes one strike: under three, so the pause lifts", rm.status === 200 && rm.json.data.active === 2 && !(await prisma.musicianProfile.findUniqueOrThrow({ where: { id: P.musician.id } })).strikePausedAt);
  check("  removing it again is refused", (await api("PATCH", "/api/admin/strikes", admin, { action: "remove-strike", strikeId: strikeIds[0] })).status === 409);
  await prisma.creatorStrike.create({ data: { musicianId: P.musician.id, bookingId: booking.id, reason: "test", expiresAt: new Date(Date.now() + DAY) } });
  await prisma.musicianProfile.update({ where: { id: P.musician.id }, data: { strikePausedAt: new Date() } });
  const cp = await api("PATCH", "/api/admin/strikes", admin, { action: "clear-pause", musicianId: P.musician.id });
  check("admin can lift a pause directly", cp.status === 200 && !(await prisma.musicianProfile.findUniqueOrThrow({ where: { id: P.musician.id } })).strikePausedAt);
  const acc2 = await api("PATCH", `/api/bookings/${pending.id}`, P.mUser, { action: "accept" });
  check("  the creative is no longer blocked by the pause", acc2.status !== 403, `${acc2.status}`);

  // ===== cancelling a milestone booking =====
  { const C = await mkMilestones(P, [100, 100], [20, 30], 24 * 1);
    await fund(P, C.booking.id, C.ms[0].id);
    await mp(C.booking.id, C.ms[0].id, P.mUser, { action: "submit" });
    await mp(C.booking.id, C.ms[0].id, P.vUser, { action: "approve" });
    await fund(P, C.booking.id, C.ms[1].id);
    const t2 = await prisma.marketplaceTransaction.findFirstOrThrow({ where: { bookingId: C.booking.id, providerPaymentId: (await ms(C.ms[1].id)).stripePaymentIntentId } });
    const prev = await api("GET", `/api/bookings/${C.booking.id}/cancel-preview`, P.vUser);
    const c = await api("PATCH", `/api/bookings/${C.booking.id}`, P.vUser, { action: "cancel" });
    const r1 = await refundedCents((await ms(C.ms[0].id)).stripePaymentIntentId!); const r2 = await refundedCents(t2.providerPaymentId!);
    check("client cancels with milestone 2 funded (just now): milestone 1 untouched, milestone 2 fully refunded (105.00)", c.status === 200 && r1 === 0 && r2 === 10500 && (await get(C.booking.id)).status === "cancelled", `preview ${JSON.stringify(prev.json?.data?.refundAmount)} r1 ${r1} r2 ${r2}`);
    check("  the approved milestone is still paid out after the hold", (await ms(C.ms[0].id)).status === "approved" && (await ms(C.ms[0].id)).payoutStatus === "pending");
    check("  the refunded milestone pays the creative nothing", (await ms(C.ms[1].id)).payoutStatus === "cancelled" || (await ms(C.ms[1].id)).status !== "paid");
  }
  { const C = await mkMilestones(P, [100, 100], [20, 30], 24 * 10);
    await fund(P, C.booking.id, C.ms[0].id);
    const t = await prisma.marketplaceTransaction.findFirstOrThrow({ where: { bookingId: C.booking.id } });
    const c = await api("PATCH", `/api/bookings/${C.booking.id}`, P.mUser, { action: "cancel", cancelReason: "unavailable" });
    check("creator cancels: the funded unapproved milestone is refunded in full (105.00)", c.status === 200 && (await refundedCents(t.providerPaymentId!)) === 10500, `${c.status} ${await refundedCents(t.providerPaymentId!)}c`);
  }
  { const C = await mkMilestones(P, [100, 100], [20, 30], 24 * 10);
    await fund(P, C.booking.id, C.ms[0].id);
    await mp(C.booking.id, C.ms[0].id, P.mUser, { action: "submit" });
    check("client can't cancel while submitted work is waiting for review", (await api("PATCH", `/api/bookings/${C.booking.id}`, P.vUser, { action: "cancel" })).status === 409);
  }
  { const C = await mkMilestones(P, [100, 100], [20, 30], 24 * 4);
    await prisma.bookingMilestone.update({ where: { id: C.ms[0].id }, data: { fundingDueAt: new Date(Date.now() - HOUR) } });
    const sw = await sweepLateness();
    check("a client who doesn't fund in time: the booking ends, nothing was charged", sw.unfunded.includes(C.booking.id) && (await get(C.booking.id)).status === "cancelled" && (await prisma.marketplaceTransaction.count({ where: { bookingId: C.booking.id } })) === 0);
  }
  { const C = await mkMilestones(P, [100, 100], [20, 30], 24 * 4);
    await fund(P, C.booking.id, C.ms[0].id);
    await prisma.bookingDispute.create({ data: { bookingId: C.booking.id, kind: "refund_request", timing: "post_event", initiatedBy: "venue", initiatorUserId: P.vUser.id, reason: "A dispute about this milestone.", status: "pending_response", responseDeadline: new Date(Date.now() + 5 * DAY) } });
    check("while a dispute is open, submitting a milestone is refused", (await mp(C.booking.id, C.ms[0].id, P.mUser, { action: "submit" })).status === 409);
  }

  // ===== reliability score and profile =====
  { const R = await mkPair("r");
    const noScore = await getReliability(R.musician.id);
    check("a new creative has no reliability score", noScore === null);
    const page0 = await fetch(`${BASE}/artists/${R.musician.id}`).then((r) => r.text());
    check("  the profile shows no reliability line", !page0.includes("Reliability ") || !/Reliability \d+\/100/.test(page0));
    for (let i = 0; i < 5; i++) {
      await prisma.booking.create({ data: { musicianId: R.musician.id, venueId: R.venue.id, title: `Done ${i}`, eventType: "Gig", eventDate: new Date(Date.now() - 20 * DAY), startTime: "20:00", endTime: "22:00", fee: 100, status: "completed", paymentStatus: "paid", source: "direct_request", creatorRespondedAt: new Date(Date.now() - 22 * DAY + HOUR), createdAt: new Date(Date.now() - 22 * DAY) } });
    }
    const score = await getReliability(R.musician.id);
    check("with 5 clean completed bookings the score is 100", score === 100, `${score}`);
    const page1 = await fetch(`${BASE}/artists/${R.musician.id}`).then((r) => r.text());
    check("  the profile shows the score and the 'How is this calculated?' link", /Reliability[^0-9]*100\/100/.test(page1.replace(/<!-- -->/g, "")) && page1.includes("How is this calculated?") && page1.includes('href="/reliability"'));
    const page = await fetch(`${BASE}/reliability`);
    check("  the explainer page loads", page.status === 200 && (await page.text()).includes("How the reliability score works"));
    await prisma.creatorStrike.create({ data: { musicianId: R.musician.id, bookingId: (await prisma.booking.findFirstOrThrow({ where: { musicianId: R.musician.id } })).id, reason: "t", expiresAt: new Date(Date.now() + DAY) } });
    check("  an active strike lowers it to 95", (await getReliability(R.musician.id)) === 95);
  }
} catch (error) {
  console.log("HARNESS ERROR:", error);
  check("harness ran to completion", false, String(error).slice(0, 300));
} finally {
  const bookings = await prisma.booking.findMany({ where: { OR: [{ venue: { userId: { startsWith: TAG } } }, { musician: { userId: { startsWith: TAG } } }] }, select: { id: true } });
  const ids = bookings.map((b) => b.id);
  await prisma.musicianProfile.updateMany({ where: { user: { id: { startsWith: TAG } } }, data: { stripeConnectAccountId: null } });
  await prisma.musicianProfile.update({ where: { id: donor.id }, data: { stripeConnectAccountId: ACCT } });
  const txIds = (await prisma.marketplaceTransaction.findMany({ where: { bookingId: { in: ids } }, select: { id: true } })).map((t) => t.id);
  await prisma.payout.deleteMany({ where: { transactionId: { in: txIds } } });
  await prisma.bookingDispute.deleteMany({ where: { bookingId: { in: ids } } });
  await prisma.creatorStrike.deleteMany({ where: { OR: [{ bookingId: { in: ids } }, { musician: { userId: { startsWith: TAG } } }] } });
  await prisma.lateFeeWaiver.deleteMany({ where: { bookingId: { in: ids } } });
  await prisma.bookingExtension.deleteMany({ where: { bookingId: { in: ids } } });
  await prisma.marketplaceTransaction.deleteMany({ where: { bookingId: { in: ids } } });
  await prisma.bookingMilestone.deleteMany({ where: { bookingId: { in: ids } } });
  await prisma.booking.deleteMany({ where: { id: { in: ids } } });
  await prisma.musicianProfile.deleteMany({ where: { userId: { startsWith: TAG } } });
  await prisma.venueProfile.deleteMany({ where: { userId: { startsWith: TAG } } });
  await prisma.auditLog.deleteMany({ where: { OR: [{ actorUserId: { startsWith: TAG } }, { targetId: { in: ids } }] } }).catch(() => {});
  await prisma.user.deleteMany({ where: { id: { startsWith: TAG } } });
  for (const c of customers) await stripe.customers.del(c).catch(() => {});
  const restored = await prisma.musicianProfile.findUnique({ where: { id: donor.id }, select: { stripeConnectAccountId: true } });
  console.log("\nConnect account restored:", restored?.stripeConnectAccountId === ACCT, "| temp users left:", await prisma.user.count({ where: { id: { startsWith: "tmp-mile" } } }));
  console.log(`${results.filter((r) => r.ok).length} passed, ${results.filter((r) => !r.ok).length} failed`);
  await prisma.$disconnect(); process.exit(results.some((r) => !r.ok) ? 1 : 0);
}
