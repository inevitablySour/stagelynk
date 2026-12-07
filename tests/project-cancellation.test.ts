import assert from "node:assert/strict";
import test from "node:test";
import { isTimedProject, projectRefund } from "../src/lib/cancellation-policy";
import { serializeProject } from "../src/lib/project-status";

const HOUR = 3600_000;
const DAY = 24 * HOUR;
const accepted = new Date("2026-12-01T10:00:00Z");
const due = new Date(accepted.getTime() + 20 * DAY);
const at = (ms: number) => new Date(accepted.getTime() + ms);

test("a project cancelled within 48 hours, before work starts, is refunded in full", () => {
  assert.deepEqual(projectRefund({ acceptedAt: accepted, dueAt: due }, at(1 * HOUR)), { ratio: 1, kept: 0, reason: "project_free_window" });
  assert.equal(projectRefund({ acceptedAt: accepted, dueAt: due }, at(48 * HOUR)).ratio, 1);
});

test("starting the work ends the free window", () => {
  const r = projectRefund({ acceptedAt: accepted, dueAt: due, startedAt: at(2 * HOUR) }, at(3 * HOUR));
  assert.equal(r.reason, "project_share_kept");
  assert.equal(r.kept, 0.25);
  assert.equal(r.ratio, 0.75);
});

test("after the free window the creator keeps a share that steps up with the time passed", () => {
  const share = (days: number) => projectRefund({ acceptedAt: accepted, dueAt: due }, at(days * DAY)).kept;
  assert.equal(share(3), 0.25);   // 15% of 20 days
  assert.equal(share(4.9), 0.25); // just under 25%
  assert.equal(share(5), 0.5);    // 25% exactly moves up a step
  assert.equal(share(9), 0.5);
  assert.equal(share(10), 0.75);
  assert.equal(share(14), 0.75);
  assert.equal(share(15), 1);
  assert.equal(share(19), 1);
});

test("refund plus kept share always make the whole payment", () => {
  for (const days of [3, 6, 11, 16, 25]) {
    const r = projectRefund({ acceptedAt: accepted, dueAt: due }, at(days * DAY));
    assert.equal(Math.round((r.ratio + r.kept) * 100) / 100, 1);
  }
});

test("past the deadline the creator keeps everything", () => {
  assert.equal(projectRefund({ acceptedAt: accepted, dueAt: due }, at(30 * DAY)).ratio, 0);
});

test("a short project reaches the later steps quickly", () => {
  const short = new Date(accepted.getTime() + 5 * DAY);
  assert.equal(projectRefund({ acceptedAt: accepted, dueAt: short }, at(3 * DAY)).kept, 0.75); // 60% passed
  assert.equal(projectRefund({ acceptedAt: accepted, dueAt: short }, at(2.5 * DAY)).kept, 0.75);
  assert.equal(projectRefund({ acceptedAt: accepted, dueAt: short }, at(1 * DAY)).ratio, 1); // still inside 48h
});

test("a deadline that is not after acceptance leaves nothing to refund once the free window ends", () => {
  assert.equal(projectRefund({ acceptedAt: accepted, dueAt: accepted }, at(3 * DAY)).ratio, 0);
});

test("only single-payment project bookings use the project rules", () => {
  assert.equal(isTimedProject({ source: "project_application", paymentStructure: "full_sum" }), true);
  assert.equal(isTimedProject({ source: "project_application", paymentStructure: "deposit_balance" }), true);
  assert.equal(isTimedProject({ source: "project_application", paymentStructure: "milestone" }), false);
  assert.equal(isTimedProject({ source: "direct_request", paymentStructure: "full_sum" }), false);
  assert.equal(isTimedProject({ source: "job_application", paymentStructure: "full_sum" }), false);
});

test("delivered work shows when it is approved automatically", () => {
  const delivered = new Date("2026-12-05T10:00:00Z");
  const state = serializeProject({ source: "project_application", paymentStructure: "full_sum", dueDate: null, eventDate: delivered, createdAt: delivered, workStartedAt: null, deliveredAt: delivered, deliveryNote: "link", deliveryApprovedAt: null });
  assert.equal(state.timed, true);
  assert.equal(state.reviewBy, "2026-12-08T10:00:00.000Z");
  assert.equal(serializeProject({ source: "direct_request", paymentStructure: "full_sum", dueDate: null, eventDate: delivered, createdAt: delivered, workStartedAt: null, deliveredAt: null, deliveryNote: null, deliveryApprovedAt: null }).reviewBy, null);
});
