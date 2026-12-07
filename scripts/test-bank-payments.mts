/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * End-to-end check of pay-by-bank (iDEAL / Bancontact) against Stripe TEST mode.
 *
 * Needs a production build running with the feature on:
 *   npm run build && BANK_PAYMENTS_ENABLED=true npx next start -p 3100
 * and a browser helper that presses Stripe's test "Authorize" / "Fail" buttons:
 *   BANK_AUTH_HELPER=/path/to/bank-auth.mjs (usage: node bank-auth.mjs <url> authorize|fail)
 *
 *   env bash -c 'set -a; source .env.local; set +a; BANK_AUTH_HELPER=... npx tsx scripts/test-bank-payments.mts'
 * Creates temporary accounts and removes them afterwards. Refuses live keys.
 */
if (!(process.env.STRIPE_SECRET_KEY ?? "").startsWith("sk_test")) { console.error("Refusing to run: Stripe test keys only."); process.exit(1); }
if (!process.env.BANK_AUTH_HELPER) { console.error("Set BANK_AUTH_HELPER."); process.exit(1); }
process.env.BANK_PAYMENTS_ENABLED = "true";
import Stripe from "stripe";
import { execFileSync } from "node:child_process";
import { encode } from "next-auth/jwt";
import { prisma } from "../src/lib/db";
import { toMinorUnits } from "../src/lib/stripe";
import { cancelBooking } from "../src/lib/booking-settlement";
import { sweepBankPayments } from "../src/lib/bank-payments";
import { calculateMarketplaceFees } from "../src/lib/marketplace-fees";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);
const BASE = "http://localhost:3100";
const TAG = `tmp-bank-${Date.now()}`;
const results: { ok: boolean }[] = [];
const check = (name: string, ok: boolean, detail = "") => { results.push({ ok }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  [" + detail + "]" : ""}`); };
const near = (a: number, b: number, eps = 0.011) => Math.abs(a - b) <= eps;
const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET!;
const cookieName = "authjs.session-token";
type U = { id: string; role: string; email: string };
async function api(method: string, path: string, user: U | null, body?: unknown) {
  const token = user ? await encode({ token: { sub: user.id, role: user.role, sessionVersion: 0, name: "Tmp", email: user.email }, secret, salt: cookieName }) : "";
  const res = await fetch(BASE + path, { method, headers: { "Content-Type": "application/json", ...(token ? { Cookie: `${cookieName}=${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, json: await res.json().catch(() => null) as any };
}
const users: string[] = [];
async function mkUser(role: "venue" | "musician", suffix: string) {
  const id = `${TAG}-${suffix}`; users.push(id);
  return prisma.user.create({ data: { id, email: `${id}@example.test`, name: "Tmp", role, termsAcceptedAt: new Date() } });
}
async function mkPair(suffix: string) {
  const vUser = await mkUser("venue", `v${suffix}`); const mUser = await mkUser("musician", `m${suffix}`);
  const venue = await prisma.venueProfile.create({ data: { userId: vUser.id, venueName: `Tmp Venue ${suffix}` } });
  const musician = await prisma.musicianProfile.create({ data: { userId: mUser.id, stageName: `Tmp Creative ${suffix}` } });
  return { vUser, mUser, venue, musician };
}
const DAY = 86400000;
const dateStr = (days: number) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10);
const request = (P: any, fee: number, days: number, extra: Record<string, unknown> = {}) =>
  api("POST", "/api/bookings", P.vUser, { musicianId: P.musician.id, title: "Bank test", eventType: "Live performance", eventDate: dateStr(days), startTime: "20:00", endTime: "23:00", fee, currency: "EUR", paymentMethodKind: "bank", ...extra });
async function requestAndAccept(P: any, fee: number, days: number) {
  const r = await request(P, fee, days);
  const id = r.json?.data?.id as string;
  const a = await api("PATCH", `/api/bookings/${id}`, P.mUser, { action: "accept" });
  return { id, r, a };
}
const webhook = async (type: string, object: unknown) => {
  const payload = JSON.stringify({ id: `evt_${Date.now()}_${Math.random()}`, object: "event", type, data: { object } });
  const header = stripe.webhooks.generateTestHeaderString({ payload, secret: process.env.STRIPE_WEBHOOK_SECRET! });
  const res = await fetch(`${BASE}/api/stripe/webhook`, { method: "POST", headers: { "stripe-signature": header, "Content-Type": "application/json" }, body: payload });
  return res.status;
};
async function payWithBank(P: any, bookingId: string, action: "authorize" | "fail", method: "ideal" | "bancontact" = "ideal") {
  const start = await api("POST", `/api/bookings/${bookingId}/pay-by-bank`, P.vUser);
  if (!start.json?.success) return { start, pi: null as any };
  const confirmed = await stripe.paymentIntents.confirm(start.json.paymentIntentId, { payment_method_data: { type: method }, return_url: "https://example.com/return" } as never);
  execFileSync("node", [process.env.BANK_AUTH_HELPER!, confirmed.next_action!.redirect_to_url!.url!, action], { stdio: "pipe", timeout: 60000 });
  const pi = await stripe.paymentIntents.retrieve(start.json.paymentIntentId);
  return { start, pi };
}
const open: string[] = [];

try {
  const P = await mkPair("a");
  const other = await mkPair("other");

  // ===== options =====
  const q = (o: Record<string, string>) => api("GET", "/api/bookings/payment-options?" + new URLSearchParams({ fee: "2000", currency: "EUR", structure: "full_sum", eventDate: dateStr(10), startTime: "20:00", ...o }), P.vUser);
  const o1 = await q({}); check("options: bank is offered for a full-sum euro booking 10 days out", o1.json?.bank?.available === true && o1.json.bank.methods.includes("ideal") && o1.json.bank.methods.includes("bancontact"));
  check("options: not offered 1 day out", (await q({ eventDate: dateStr(1) })).json?.bank?.reason === "too_soon");
  check("options: not offered for a deposit booking", (await q({ structure: "deposit_balance" })).json?.bank?.reason === "structure");
  check("options: not offered in dollars", (await q({ currency: "USD" })).json?.bank?.reason === "currency");

  // ===== request =====
  const card = await request(P, 1000, 10, { paymentMethodKind: "card" });
  check("request: a card booking without a card is still refused", card.status === 400, `${card.status}`);
  check("request: bank booking 1 day out is refused", (await request(P, 1000, 1)).status === 400);
  check("request: bank + deposit is refused", (await request(P, 1000, 10, { paymentStructure: "deposit_balance" })).status === 400);
  const r = await request(P, 1000, 10);
  const id = r.json?.data?.id as string;
  const b0 = await prisma.booking.findUniqueOrThrow({ where: { id } });
  const cardTotal = calculateMarketplaceFees(1000).totalChargeAmount;
  check("request: bank booking created pending, unpaid, no hold", r.status === 201 && b0.paymentMethodKind === "bank" && b0.paymentStatus === "pending" && b0.stripePaymentIntentId === null && b0.status === "pending");
  check("request: client total uses the cheaper bank rate", b0.totalChargeAmount < cardTotal && near(b0.platformFeeAmount, 50), `${b0.totalChargeAmount} vs card ${cardTotal}`);
  check("pay before acceptance is refused", (await api("POST", `/api/bookings/${id}/pay-by-bank`, P.vUser)).status === 409);

  // ===== accept =====
  const a = await api("PATCH", `/api/bookings/${id}`, P.mUser, { action: "accept" });
  const b1 = await prisma.booking.findUniqueOrThrow({ where: { id } });
  check("accept: accepted, still unpaid, with a payment deadline about 72h away", a.status === 200 && b1.status === "accepted" && b1.paymentStatus === "pending" && !!b1.paymentDueAt && Math.abs(b1.paymentDueAt.getTime() - (Date.now() + 3 * DAY)) < 3600_000, `${a.status} ${b1.paymentDueAt?.toISOString()}`);
  check("accept: no payout is scheduled before payment", b1.payoutReleaseAt === null);
  check("unpaid booking can't be completed", (await api("PATCH", `/api/bookings/${id}`, P.mUser, { action: "complete" })).status === 409);

  // ===== pay =====
  check("another client can't pay this booking", (await api("POST", `/api/bookings/${id}/pay-by-bank`, other.vUser)).status === 404);
  const s1 = await api("POST", `/api/bookings/${id}/pay-by-bank`, P.vUser);
  const pi1 = await stripe.paymentIntents.retrieve(s1.json.paymentIntentId); open.push(pi1.id);
  check("pay: payment started for the exact total, bank methods only", s1.status === 200 && pi1.amount === toMinorUnits(b1.totalChargeAmount) && pi1.currency === "eur" && JSON.stringify([...pi1.payment_method_types].sort()) === JSON.stringify(["bancontact", "ideal"]), `${pi1.amount} ${pi1.payment_method_types}`);
  const s2 = await api("POST", `/api/bookings/${id}/pay-by-bank`, P.vUser);
  check("pay: coming back reuses the same payment", s2.json?.paymentIntentId === s1.json.paymentIntentId);

  // failed attempt first
  const failed = await payWithBank(P, id, "fail");
  check("failed bank attempt: payment returns to 'try again'", failed.pi?.status === "requires_payment_method", failed.pi?.status);
  check("  webhook for the failure leaves the booking payable", (await webhook("payment_intent.payment_failed", failed.pi)) === 200 && (await prisma.booking.findUniqueOrThrow({ where: { id } })).paymentStatus === "pending");
  const retry = await payWithBank(P, id, "authorize", "ideal");
  check("retry with iDEAL authorised at the bank", retry.pi?.status === "succeeded", retry.pi?.status);
  check("paid: nothing is recorded until the webhook arrives", (await prisma.marketplaceTransaction.count({ where: { bookingId: id } })) === 0 && (await prisma.booking.findUniqueOrThrow({ where: { id } })).paymentStatus === "pending");
  check("webhook: signed payment_intent.succeeded accepted", (await webhook("payment_intent.succeeded", retry.pi)) === 200);
  const bPaid = await prisma.booking.findUniqueOrThrow({ where: { id }, include: { transactions: true } });
  const t = bPaid.transactions[0];
  check("  booking is paid with one recorded charge", bPaid.paymentStatus === "paid" && bPaid.transactions.length === 1 && t.status === "paid" && t.providerPaymentId === retry.pi.id && near(t.totalChargeAmount, b1.totalChargeAmount) && near(t.artistPayoutAmount, 1000) && near(t.platformFeeAmount, 50));
  check("  payout is scheduled, deadline cleared", !!bPaid.payoutReleaseAt && bPaid.paymentDueAt === null);
  await webhook("payment_intent.succeeded", retry.pi);
  check("  repeating the webhook doesn't record it twice", (await prisma.marketplaceTransaction.count({ where: { bookingId: id } })) === 1);
  check("  can't pay again once paid", (await api("POST", `/api/bookings/${id}/pay-by-bank`, P.vUser)).status === 409);

  // ===== cancel a paid bank booking (20 days out would be full refund; this one is 10 days => 50%) =====
  const cr = await cancelBooking({ bookingId: id, by: "venue", actorUserId: P.vUser.id });
  const refunded = (await stripe.refunds.list({ payment_intent: retry.pi.id })).data.reduce((s, x) => s + x.amount, 0);
  check("cancel 10 days out: 50% refund of fee + platform fee goes back to the bank (525.00)", cr.ratio === 0.5 && near(cr.refundAmount, 525) && refunded === 52500, `${cr.refundAmount} / ${refunded}c`);

  // ===== full refund path, Bancontact =====
  const far = await requestAndAccept(P, 500, 20);
  const bc = await payWithBank(P, far.id, "authorize", "bancontact");
  await webhook("payment_intent.succeeded", bc.pi);
  const cr2 = await cancelBooking({ bookingId: far.id, by: "venue", actorUserId: P.vUser.id });
  const refunded2 = (await stripe.refunds.list({ payment_intent: bc.pi.id })).data.reduce((s, x) => s + x.amount, 0);
  check("Bancontact: paid, then cancelled 20 days out refunds fee + platform fee (525.00)", bc.pi.status === "succeeded" && cr2.ratio === 1 && near(cr2.refundAmount, 525) && refunded2 === 52500, `${cr2.refundAmount} / ${refunded2}c`);

  // ===== cancelling before paying =====
  const unpaid = await requestAndAccept(P, 300, 10);
  const startedUnpaid = await api("POST", `/api/bookings/${unpaid.id}/pay-by-bank`, P.vUser); open.push(startedUnpaid.json.paymentIntentId);
  const cu = await cancelBooking({ bookingId: unpaid.id, by: "venue", actorUserId: P.vUser.id });
  const bu = await prisma.booking.findUniqueOrThrow({ where: { id: unpaid.id } });
  check("cancel before paying: cancelled, nothing owed, open payment withdrawn", cu.unpaid && bu.status === "cancelled" && bu.paymentStatus === "cancelled" && (await stripe.paymentIntents.retrieve(startedUnpaid.json.paymentIntentId)).status === "canceled");

  // ===== late payment after cancellation is returned =====
  const late = await requestAndAccept(P, 400, 10);
  const lp = await payWithBank(P, late.id, "authorize");
  await prisma.booking.update({ where: { id: late.id }, data: { status: "cancelled", paymentStatus: "cancelled" } });
  await webhook("payment_intent.succeeded", lp.pi);
  const lateRefund = (await stripe.refunds.list({ payment_intent: lp.pi.id })).data.reduce((s, x) => s + x.amount, 0);
  const bl = await prisma.booking.findUniqueOrThrow({ where: { id: late.id } });
  check("late payment on a cancelled booking is returned in full and not recorded", lateRefund === lp.pi.amount && (await prisma.marketplaceTransaction.count({ where: { bookingId: late.id } })) === 0 && bl.status === "cancelled" && bl.paymentStatus === "cancelled", `${lateRefund}/${lp.pi.amount}`);
  const lateCharge = await stripe.charges.retrieve(lp.pi.latest_charge as string);
  await webhook("charge.refunded", lateCharge);
  check("  the refund notification leaves the cancelled booking cancelled", (await prisma.booking.findUniqueOrThrow({ where: { id: late.id } })).paymentStatus === "cancelled");

  // ===== wrong amount is returned =====
  const wrong = await requestAndAccept(P, 250, 10);
  const wpi = await stripe.paymentIntents.create({ amount: 5000, currency: "eur", allowed_payment_method_types: ["ideal"], metadata: { kind: "booking_bank", bookingId: wrong.id, userId: P.vUser.id } } as never);
  const wconf = await stripe.paymentIntents.confirm(wpi.id, { payment_method_data: { type: "ideal" }, return_url: "https://example.com/r" } as never);
  execFileSync("node", [process.env.BANK_AUTH_HELPER!, wconf.next_action!.redirect_to_url!.url!, "authorize"], { stdio: "pipe", timeout: 60000 });
  const wdone = await stripe.paymentIntents.retrieve(wpi.id);
  await webhook("payment_intent.succeeded", wdone);
  const wrefund = (await stripe.refunds.list({ payment_intent: wpi.id })).data.reduce((s, x) => s + x.amount, 0);
  check("a payment for the wrong amount is returned and the booking stays unpaid", wrefund === 5000 && (await prisma.booking.findUniqueOrThrow({ where: { id: wrong.id } })).paymentStatus === "pending" && (await prisma.marketplaceTransaction.count({ where: { bookingId: wrong.id } })) === 0);

  // ===== expiry sweep =====
  const exp = await requestAndAccept(P, 350, 10);
  const es = await api("POST", `/api/bookings/${exp.id}/pay-by-bank`, P.vUser); open.push(es.json.paymentIntentId);
  await prisma.booking.update({ where: { id: exp.id }, data: { paymentDueAt: new Date(Date.now() - 1000) } });
  const rem = await requestAndAccept(P, 360, 10);
  await prisma.booking.update({ where: { id: rem.id }, data: { paymentDueAt: new Date(Date.now() + 12 * 3600_000) } });
  const missed = await requestAndAccept(P, 370, 10);
  const mp = await payWithBank(P, missed.id, "authorize");
  await prisma.booking.update({ where: { id: missed.id }, data: { paymentDueAt: new Date(Date.now() - 1000) } });
  const reminded: string[] = [], expired: string[] = [];
  const sweep = await sweepBankPayments({ onExpired: async (x) => { expired.push(x.id); }, onReminder: async (x) => { reminded.push(x.id); } });
  const be = await prisma.booking.findUniqueOrThrow({ where: { id: exp.id } });
  check("sweep: unpaid booking past its deadline is cancelled and its open payment withdrawn", be.status === "cancelled" && be.paymentStatus === "cancelled" && sweep.expired.some((x) => x.id === exp.id) && (await stripe.paymentIntents.retrieve(es.json.paymentIntentId)).status === "canceled");
  check("sweep: client near the deadline gets one reminder", reminded.includes(rem.id) && (await prisma.booking.findUniqueOrThrow({ where: { id: rem.id } })).status === "accepted");
  const sweep2 = await sweepBankPayments({});
  check("  and not a second one", !sweep2.reminded.some((x) => x.id === rem.id));
  const bm = await prisma.booking.findUniqueOrThrow({ where: { id: missed.id } });
  check("sweep: a payment that went through but whose webhook was missed is recorded, not cancelled", mp.pi.status === "succeeded" && bm.paymentStatus === "paid" && bm.status === "accepted" && sweep.paidLate.some((x) => x.id === missed.id));
  check("sweep: other bookings are untouched", !expired.includes(rem.id) && !expired.includes(missed.id));

  // ===== cron route =====
  const cron = await fetch(`${BASE}/api/cron/booking-expiry`, { headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` } });
  const cronJson: any = await cron.json().catch(() => null);
  check("cron route runs and reports bank results", cron.status === 200 && cronJson?.bank && typeof cronJson.bank.expired === "number", JSON.stringify(cronJson));
  check("cron route refuses without the secret", (await fetch(`${BASE}/api/cron/booking-expiry`)).status === 401);
} catch (error) {
  console.log("HARNESS ERROR:", error);
  check("harness ran to completion", false, String(error).slice(0, 300));
} finally {
  for (const pi of open) await stripe.paymentIntents.cancel(pi).catch(() => {});
  const bookings = await prisma.booking.findMany({ where: { OR: [{ venue: { userId: { startsWith: TAG } } }, { musician: { userId: { startsWith: TAG } } }] }, select: { id: true } });
  await prisma.booking.deleteMany({ where: { id: { in: bookings.map((b) => b.id) } } });
  await prisma.musicianProfile.deleteMany({ where: { userId: { startsWith: TAG } } });
  await prisma.venueProfile.deleteMany({ where: { userId: { startsWith: TAG } } });
  await prisma.auditLog.deleteMany({ where: { OR: [{ actorUserId: { startsWith: TAG } }, { targetId: { in: bookings.map((b) => b.id) } }] } }).catch(() => {});
  await prisma.user.deleteMany({ where: { id: { startsWith: TAG } } });
  console.log("\ntemp users left:", await prisma.user.count({ where: { id: { startsWith: "tmp-bank" } } }));
  console.log(`${results.filter((r) => r.ok).length} passed, ${results.filter((r) => !r.ok).length} failed`);
  await prisma.$disconnect(); process.exit(results.some((r) => !r.ok) ? 1 : 0);
}
