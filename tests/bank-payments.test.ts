import assert from "node:assert/strict";
import test from "node:test";
import { bankPaymentDeadline, bankPaymentOffer, bankPaymentsEnabled, canPayByBank, enabledBankMethods, bankMinimumFee } from "../src/lib/bank-payments";
import { calculateMarketplaceFees } from "../src/lib/marketplace-fees";

const HOUR = 60 * 60 * 1000;
const now = new Date("2026-12-01T10:00:00Z");
const on: Record<string, string> = { BANK_PAYMENTS_ENABLED: "true" };
const input = { fee: 2000, currency: "EUR", structure: "full_sum" as const, eventStart: new Date(now.getTime() + 10 * 24 * HOUR) };

test("pay by bank stays off until it is switched on", () => {
  assert.equal(bankPaymentsEnabled({}), false);
  assert.deepEqual(bankPaymentOffer(input, now, {}), { available: false, reason: "disabled" });
  assert.deepEqual(bankPaymentOffer(input, now, { BANK_PAYMENTS_ENABLED: "false" }), { available: false, reason: "disabled" });
});

test("pay by bank offers iDEAL and Bancontact for a full-sum euro booking", () => {
  assert.deepEqual(bankPaymentOffer(input, now, on), { available: true, methods: ["ideal", "bancontact"] });
});

test("the methods can be narrowed, and unknown ones are ignored", () => {
  assert.deepEqual(enabledBankMethods({ BANK_PAYMENT_METHODS: "bancontact" }), ["bancontact"]);
  assert.deepEqual(enabledBankMethods({ BANK_PAYMENT_METHODS: "ideal, sofort" }), ["ideal"]);
  assert.deepEqual(bankPaymentOffer(input, now, { ...on, BANK_PAYMENT_METHODS: "nothing" }), { available: false, reason: "disabled" });
});

test("pay by bank is refused where it could not work", () => {
  assert.deepEqual(bankPaymentOffer({ ...input, currency: "USD" }, now, on), { available: false, reason: "currency" });
  assert.deepEqual(bankPaymentOffer({ ...input, structure: "deposit_balance" }, now, on), { available: false, reason: "structure" });
  assert.deepEqual(bankPaymentOffer({ ...input, structure: "milestone" }, now, on), { available: false, reason: "structure" });
  assert.deepEqual(bankPaymentOffer({ ...input, eventStart: new Date(now.getTime() + 48 * HOUR) }, now, on), { available: false, reason: "too_soon" });
  assert.equal(bankPaymentOffer({ ...input, eventStart: new Date(now.getTime() + 73 * HOUR) }, now, on).available, true);
});

test("a minimum fee can be set", () => {
  const env = { ...on, BANK_PAYMENTS_MIN_FEE: "1500" };
  assert.equal(bankMinimumFee(env), 1500);
  assert.deepEqual(bankPaymentOffer({ ...input, fee: 1499 }, now, env), { available: false, reason: "amount" });
  assert.equal(bankPaymentOffer({ ...input, fee: 1500 }, now, env).available, true);
  assert.equal(bankMinimumFee({ BANK_PAYMENTS_MIN_FEE: "abc" }), 0);
});

test("the payment deadline is 72 hours, or 24 hours before the event if that is sooner", () => {
  const far = new Date(now.getTime() + 20 * 24 * HOUR);
  assert.equal(bankPaymentDeadline(now, far).getTime(), now.getTime() + 72 * HOUR);
  const close = new Date(now.getTime() + 80 * HOUR);
  assert.equal(bankPaymentDeadline(now, close).getTime(), close.getTime() - 24 * HOUR);
});

test("a booking can be paid only while accepted, unpaid and inside the window", () => {
  const base = { id: "b", status: "accepted", paymentStatus: "pending", paymentMethodKind: "bank", paymentDueAt: new Date(now.getTime() + HOUR) };
  assert.equal(canPayByBank(base, now), true);
  assert.equal(canPayByBank({ ...base, paymentStatus: "failed" }, now), true);
  assert.equal(canPayByBank({ ...base, paymentStatus: "paid" }, now), false);
  assert.equal(canPayByBank({ ...base, status: "pending" }, now), false);
  assert.equal(canPayByBank({ ...base, status: "cancelled" }, now), false);
  assert.equal(canPayByBank({ ...base, paymentMethodKind: "card" }, now), false);
  assert.equal(canPayByBank({ ...base, paymentDueAt: new Date(now.getTime() - 1) }, now), false);
  assert.equal(canPayByBank({ ...base, paymentDueAt: null }, now), false);
});

test("bank payments are grossed up with the cheaper bank rate", () => {
  const card = calculateMarketplaceFees(1000);
  const bank = calculateMarketplaceFees(1000, { method: "bank" });
  assert.ok(bank.totalChargeAmount < card.totalChargeAmount);
  assert.equal(bank.platformFeeAmount, card.platformFeeAmount);
  assert.equal(bank.artistPayoutAmount, 1000);
  assert.equal(bank.processorFeeEstimate, Math.round((bank.totalChargeAmount - 1050) * 100) / 100);
});
