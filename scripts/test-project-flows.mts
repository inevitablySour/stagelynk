/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * End-to-end check of project bookings (time-based cancellation share, start,
 * delivery, approval) and of a creative cancelling with a reason, against Stripe
 * TEST mode. Needs `npm run build && npx next start -p 3100` first.
 *
 *   env bash -c 'set -a; source .env.local; set +a; npx tsx scripts/test-project-flows.mts'
 */
if (!(process.env.STRIPE_SECRET_KEY ?? "").startsWith("sk_test")) { console.error("Refusing to run: Stripe test keys only."); process.exit(1); }
import Stripe from "stripe";
import { encode } from "next-auth/jwt";
import { prisma } from "../src/lib/db";
import { toMinorUnits } from "../src/lib/stripe";
import { planPayment } from "../src/lib/payment-structures";
import { autoApproveDeliveries } from "../src/lib/project-delivery";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);
const BASE = "http://localhost:3100";
const TAG = `tmp-proj-${Date.now()}`;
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

try {
  const P = await mkPair("a");
  const admin = await mkUser("admin", "admin");

  // ===== client cancels =====
  { const { booking, pi } = await mkProject(P, { acceptedHoursAgo: 2, dueInDays: 14 });
    const prev = await api("GET", `/api/bookings/${booking.id}/cancel-preview`, P.vUser);
    check("preview: within 48 hours, work not started => full refund", prev.json?.data?.reason === "project_free_window" && prev.json.data.ratio === 1 && near(prev.json.data.refundAmount, 105), JSON.stringify(prev.json?.data));
    const c = await api("PATCH", `/api/bookings/${booking.id}`, P.vUser, { action: "cancel" });
    check("client cancels within 48h: refunded 105.00", c.status === 200 && (await refundedCents(pi.id)) === 10500 && (await get(booking.id)).status === "cancelled", `${c.status} ${await refundedCents(pi.id)}c`);
  }
  { const { booking, pi } = await mkProject(P, { acceptedHoursAgo: 4 * 24, dueInDays: 10 });
    const c = await api("PATCH", `/api/bookings/${booking.id}`, P.vUser, { action: "cancel" });
    const b = await get(booking.id);
    check("client cancels 4 of 14 days in: creator keeps 50%, refund 52.50", c.status === 200 && c.json.settlement.keptShare === 0.5 && (await refundedCents(pi.id)) === 5250 && b.payoutStatus === "pending" && near(c.json.settlement.creatorEarns, 50), `${await refundedCents(pi.id)}c, earns ${c.json?.settlement?.creatorEarns}`);
  }
  { const { booking, pi } = await mkProject(P, { acceptedHoursAgo: 1, dueInDays: 14 });
    check("client can't mark work as started", (await api("PATCH", `/api/bookings/${booking.id}`, P.vUser, { action: "start-work" })).status === 403);
    const s = await api("PATCH", `/api/bookings/${booking.id}`, P.mUser, { action: "start-work" });
    check("creator marks the project as started", s.status === 200 && !!(await get(booking.id)).workStartedAt);
    check("  starting twice is refused", (await api("PATCH", `/api/bookings/${booking.id}`, P.mUser, { action: "start-work" })).status === 409);
    const c = await api("PATCH", `/api/bookings/${booking.id}`, P.vUser, { action: "cancel" });
    check("client cancels after work started (1 hour in): free window is gone, creator keeps 25%, refund 78.75", c.status === 200 && c.json.settlement.reason === "project_share_kept" && (await refundedCents(pi.id)) === 7875, `${await refundedCents(pi.id)}c`);
  }

  // ===== delivery =====
  { const { booking } = await mkProject(P, { acceptedHoursAgo: 30, dueInDays: 10 });
    check("deliver needs a note", (await api("PATCH", `/api/bookings/${booking.id}`, P.mUser, { action: "deliver" })).status === 400);
    check("client can't deliver", (await api("PATCH", `/api/bookings/${booking.id}`, P.vUser, { action: "deliver", deliveryNote: "here is the link" })).status === 403);
    check("creator can't use 'complete' on a project", (await api("PATCH", `/api/bookings/${booking.id}`, P.mUser, { action: "complete" })).status === 400);
    const d = await api("PATCH", `/api/bookings/${booking.id}`, P.mUser, { action: "deliver", deliveryNote: "https://example.com/files" });
    const b = await get(booking.id);
    check("creator delivers the work", d.status === 200 && !!b.deliveredAt && b.deliveryNote === "https://example.com/files" && !!b.workStartedAt && b.status === "accepted");
    const prev = await api("GET", `/api/bookings/${booking.id}/cancel-preview`, P.vUser);
    check("delivered work can't be cancelled by the client", !!prev.json?.data?.blocked && (await api("PATCH", `/api/bookings/${booking.id}`, P.vUser, { action: "cancel" })).status === 409);
    check("creator can't approve their own delivery", (await api("PATCH", `/api/bookings/${booking.id}`, P.mUser, { action: "approve-delivery" })).status === 403);
    const a = await api("PATCH", `/api/bookings/${booking.id}`, P.vUser, { action: "approve-delivery" });
    const done = await get(booking.id);
    check("client approves: completed, payout scheduled", a.status === 200 && done.status === "completed" && !!done.deliveryApprovedAt && !!done.payoutReleaseAt && done.payoutReleaseAt.getTime() > Date.now(), `${done.payoutReleaseAt?.toISOString()} hold ${done.payoutHoldDays}`);
    check("  approving twice is refused", (await api("PATCH", `/api/bookings/${booking.id}`, P.vUser, { action: "approve-delivery" })).status === 409);
  }
  { const { booking } = await mkProject(P, { acceptedHoursAgo: 24 * 6, dueInDays: 10 });
    await api("PATCH", `/api/bookings/${booking.id}`, P.mUser, { action: "deliver", deliveryNote: "files are in the folder" });
    await prisma.booking.update({ where: { id: booking.id }, data: { deliveredAt: new Date(Date.now() - 80 * HOUR) } });
    const fresh = await mkProject(P, { acceptedHoursAgo: 24, dueInDays: 10 });
    await api("PATCH", `/api/bookings/${fresh.booking.id}`, P.mUser, { action: "deliver", deliveryNote: "files are in the folder" });
    const approved = await autoApproveDeliveries();
    check("auto-approval: delivery older than 72h is approved, a fresh one is not", approved.includes(booking.id) && !approved.includes(fresh.booking.id) && (await get(booking.id)).status === "completed" && (await get(fresh.booking.id)).status === "accepted");
  }
  { const { booking } = await mkProject(P, { acceptedHoursAgo: 24 * 6, dueInDays: 10 });
    await api("PATCH", `/api/bookings/${booking.id}`, P.mUser, { action: "deliver", deliveryNote: "files are in the folder" });
    await prisma.booking.update({ where: { id: booking.id }, data: { deliveredAt: new Date(Date.now() - 80 * HOUR) } });
    const dsp = await api("POST", `/api/bookings/${booking.id}/disputes`, P.vUser, { kind: "refund_request", timing: "post_event", reason: "The work doesn't match the brief we agreed." });
    const approved = await autoApproveDeliveries();
    check("a disputed delivery is not auto-approved, and the client can't approve it either", dsp.status === 200 && !approved.includes(booking.id) && (await api("PATCH", `/api/bookings/${booking.id}`, P.vUser, { action: "approve-delivery" })).status === 409);
  }

  // ===== creative cancels =====
  { const { booking, pi } = await mkProject(P, { acceptedHoursAgo: 24 * 5, dueInDays: 10 });
    check("creator cancelling a paid booking must say why", (await api("PATCH", `/api/bookings/${booking.id}`, P.mUser, { action: "cancel" })).status === 400);
    const c = await api("PATCH", `/api/bookings/${booking.id}`, P.mUser, { action: "cancel", cancelReason: "unavailable" });
    check("creator cancels because they can't do it: client refunded in full (105.00)", c.status === 200 && (await refundedCents(pi.id)) === 10500 && (await get(booking.id)).status === "cancelled", `${await refundedCents(pi.id)}c`);
  }
  { const { booking, pi } = await mkProject(P, { acceptedHoursAgo: 24 * 5, dueInDays: 10 });
    check("'client issue' needs an explanation", (await api("PATCH", `/api/bookings/${booking.id}`, P.mUser, { action: "cancel", cancelReason: "client_issue", cancelNote: "short" })).status === 400);
    const c = await api("PATCH", `/api/bookings/${booking.id}`, P.mUser, { action: "cancel", cancelReason: "client_issue", cancelNote: "The client keeps changing the brief and stopped replying." });
    const b = await get(booking.id);
    const disputes = await prisma.bookingDispute.findMany({ where: { bookingId: booking.id } });
    check("creator reports a client problem: dispute opened, payment held, nobody refunded", c.status === 200 && c.json.disputeOpened === true && disputes.length === 1 && disputes[0].initiatedBy === "musician" && disputes[0].kind === "cancellation" && b.status === "accepted" && b.paymentStatus === "paid" && (await refundedCents(pi.id)) === 0);
    check("  the client can't cancel while it is under review", (await api("PATCH", `/api/bookings/${booking.id}`, P.vUser, { action: "cancel" })).status === 409);
    check("  the creator can't pay themselves out", (await api("POST", `/api/bookings/${booking.id}/release-payout`, P.vUser)).status >= 400 && (await get(booking.id)).payoutStatus === "pending");
    const r = await api("PATCH", `/api/bookings/${booking.id}/disputes/${disputes[0].id}`, admin, { action: "resolve", resolution: "resolved_no_refund", resolutionNotes: "The client changed the brief repeatedly; the creator keeps the fee." });
    const after = await get(booking.id);
    check("admin rules for the creator: booking cancelled, no refund, payout scheduled", r.status === 200 && after.status === "cancelled" && after.payoutStatus === "pending" && !!after.payoutReleaseAt && (await refundedCents(pi.id)) === 0, `${r.status} ${after.status}/${after.payoutStatus}`);
  }
  { const { booking, pi } = await mkProject(P, { acceptedHoursAgo: 24 * 5, dueInDays: 10 });
    await api("PATCH", `/api/bookings/${booking.id}`, P.mUser, { action: "cancel", cancelReason: "client_issue", cancelNote: "The client has been abusive in messages." });
    const dsp = await prisma.bookingDispute.findFirstOrThrow({ where: { bookingId: booking.id } });
    const r = await api("PATCH", `/api/bookings/${booking.id}/disputes/${dsp.id}`, admin, { action: "resolve", resolution: "resolved_refund_full", resolutionNotes: "The creator didn't show a problem with the client." });
    const after = await get(booking.id);
    check("admin rules for the client: full refund of everything paid (106.85), booking cancelled, nothing paid out", r.status === 200 && after.status === "cancelled" && after.payoutStatus === "cancelled" && (await refundedCents(pi.id)) === 10685, `${await refundedCents(pi.id)}c ${after.status}/${after.payoutStatus}`);
  }
} catch (error) {
  console.log("HARNESS ERROR:", error);
  check("harness ran to completion", false, String(error).slice(0, 300));
} finally {
  const bookings = await prisma.booking.findMany({ where: { OR: [{ venue: { userId: { startsWith: TAG } } }, { musician: { userId: { startsWith: TAG } } }] }, select: { id: true } });
  await prisma.bookingDispute.deleteMany({ where: { bookingId: { in: bookings.map((b) => b.id) } } });
  await prisma.booking.deleteMany({ where: { id: { in: bookings.map((b) => b.id) } } });
  await prisma.musicianProfile.deleteMany({ where: { userId: { startsWith: TAG } } });
  await prisma.venueProfile.deleteMany({ where: { userId: { startsWith: TAG } } });
  await prisma.auditLog.deleteMany({ where: { OR: [{ actorUserId: { startsWith: TAG } }, { targetId: { in: bookings.map((b) => b.id) } }] } }).catch(() => {});
  await prisma.user.deleteMany({ where: { id: { startsWith: TAG } } });
  for (const c of customers) await stripe.customers.del(c).catch(() => {});
  console.log("\ntemp users left:", await prisma.user.count({ where: { id: { startsWith: "tmp-proj" } } }));
  console.log(`${results.filter((r) => r.ok).length} passed, ${results.filter((r) => !r.ok).length} failed`);
  await prisma.$disconnect(); process.exit(results.some((r) => !r.ok) ? 1 : 0);
}
