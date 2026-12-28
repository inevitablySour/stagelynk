import assert from "node:assert/strict";
import test from "node:test";
import { creativeEarnings, isAwaitingPayout, owedForBooking } from "../src/lib/earnings";
import { describePaymentState } from "../src/lib/payment-state";

test("a creative is owed the full agreed fee: platform fee and processing are never deducted", () => {
  assert.equal(owedForBooking({ status: "accepted", fee: 100 }), 100);
  assert.equal(owedForBooking({ status: "completed", fee: 350, refundedAmount: 0 }), 350);
});

test("a refund reduces what the creative is owed in proportion to the fee plus platform fee", () => {
  // Client paid 100 + 5 for the fee and platform fee; refunding half of that (52.50) halves the payout.
  assert.equal(owedForBooking({ status: "completed", fee: 100, refundedAmount: 52.5, platformFeeRate: 0.05 }), 50);
  assert.equal(owedForBooking({ status: "completed", fee: 100, refundedAmount: 105, platformFeeRate: 0.05 }), 0);
  assert.equal(owedForBooking({ status: "completed", fee: 100, refundedAmount: 500 }), 0);
});

test("only confirmed work that hasn't been paid out or cancelled is awaiting payout", () => {
  assert.equal(isAwaitingPayout({ status: "accepted", fee: 1, payoutStatus: "pending" }), true);
  assert.equal(isAwaitingPayout({ status: "completed", fee: 1, payoutStatus: "scheduled" }), true);
  assert.equal(isAwaitingPayout({ status: "completed", fee: 1, payoutStatus: "paid" }), false);
  assert.equal(isAwaitingPayout({ status: "cancelled", fee: 1, payoutStatus: "pending" }), false);
  assert.equal(isAwaitingPayout({ status: "pending", fee: 1 }), false);
  assert.equal(isAwaitingPayout({ status: "completed", fee: 1, payoutStatus: "cancelled" }), false);
});

test("earnings split paid-out money (net of reversals) from what's on its way, with no double counting", () => {
  const e = creativeEarnings(
    [
      { status: "completed", fee: 200, payoutStatus: "paid" },
      { status: "accepted", fee: 150, payoutStatus: "pending" },
      { status: "pending", fee: 999 },
    ],
    [
      { status: "paid", amount: 200, reversedAmount: 20 },
      { status: "failed", amount: 75 },
    ],
  );
  assert.deepEqual(e, { paidOut: 180, upcoming: 150, total: 330 });
});

test("payment state reads the same truth from both sides", () => {
  const held = { status: "pending", paymentStatus: "authorized" };
  assert.equal(describePaymentState(held, "client").label, "Card on hold");
  assert.equal(describePaymentState(held, "creative").label, "Card on hold");

  const charged = { status: "accepted", paymentStatus: "paid", payoutStatus: "pending", payoutReleaseAt: "2026-12-20T10:00:00Z" };
  assert.equal(describePaymentState(charged, "client").label, "Charged");
  assert.equal(describePaymentState(charged, "creative").label, "Payout 20 Dec");

  assert.equal(describePaymentState({ status: "completed", paymentStatus: "paid", payoutStatus: "paid" }, "creative").label, "Paid out");
  assert.equal(describePaymentState({ status: "cancelled", paymentStatus: "refunded" }, "client").label, "Refunded");
  assert.equal(describePaymentState({ status: "pending", paymentStatus: "pending" }, "client").label, "Not charged yet");
  assert.equal(describePaymentState({ status: "declined", paymentStatus: "cancelled" }, "creative").label, "Not charged");
  assert.equal(describePaymentState({ status: "accepted", paymentStatus: "failed" }, "client").tone, "danger");
});
