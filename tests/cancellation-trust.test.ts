import assert from "node:assert/strict";
import test from "node:test";
import { clientRefundRatio, payoutForCharge, refundForRatio, retainedShare } from "../src/lib/cancellation-policy";
import { computeTrustLevel, lowerLevel, planPayoutTiming, type TrustBooking } from "../src/lib/trust";

const day = 86400000;
const now = new Date("2026-11-20T12:00:00Z");
const inDays = (n: number) => new Date(now.getTime() + n * day);

test("refund tiers follow the terms", () => {
  assert.equal(clientRefundRatio(inDays(30), now), 1);
  assert.equal(clientRefundRatio(inDays(14.01), now), 1);
  assert.equal(clientRefundRatio(inDays(14), now), 0.5);
  assert.equal(clientRefundRatio(inDays(10), now), 0.5);
  assert.equal(clientRefundRatio(inDays(7), now), 0.5);
  assert.equal(clientRefundRatio(inDays(6.99), now), 0);
  assert.equal(clientRefundRatio(inDays(1), now), 0);
});

const charge = { performanceFee: 100, platformFeeAmount: 5, artistPayoutAmount: 100, refundedAmount: 0 };

test("refunds return fee and platform fee but never the processing fee", () => {
  assert.equal(refundForRatio(charge, 1), 105);
  assert.equal(refundForRatio(charge, 0.5), 52.5);
  assert.equal(refundForRatio(charge, 0), 0);
});

test("creator keeps what was not refunded", () => {
  assert.equal(retainedShare(charge), 1);
  assert.equal(payoutForCharge({ ...charge, refundedAmount: 52.5 }), 50);
  assert.equal(payoutForCharge({ ...charge, refundedAmount: 105 }), 0);
  assert.equal(payoutForCharge({ ...charge, refundedAmount: 500 }), 0);
});

const clean = (i: number, fee = 400): TrustBooking => ({ eventDate: new Date(2026, 0, i + 1), fee, clean: true, counts: true });

test("trust levels use clean bookings, success rate and volume", () => {
  assert.equal(computeTrustLevel({ bookings: [], lastAdverseAt: null }).level, "new");
  assert.equal(computeTrustLevel({ bookings: [clean(1), clean(2)], lastAdverseAt: null }).level, "new");
  assert.equal(computeTrustLevel({ bookings: [clean(1), clean(2), clean(3)], lastAdverseAt: null }).level, "building");
  const ten = Array.from({ length: 10 }, (_, i) => clean(i));
  assert.equal(computeTrustLevel({ bookings: ten, lastAdverseAt: null }).level, "trusted");
  // Not enough volume even with ten clean bookings.
  assert.equal(computeTrustLevel({ bookings: Array.from({ length: 10 }, (_, i) => clean(i, 100)), lastAdverseAt: null }).level, "building");
  // One problem booking in eleven keeps 10 clean bookings at about 91%: building, not trusted.
  const oneProblem = [...ten, { eventDate: new Date(2026, 5, 1), fee: 400, clean: false, counts: true }];
  assert.equal(computeTrustLevel({ bookings: oneProblem, lastAdverseAt: null }).level, "building");
  // Two problems drop the success rate to about 83%, below the 90% needed for building.
  const twoProblems = [...oneProblem, { eventDate: new Date(2026, 5, 2), fee: 400, clean: false, counts: true }];
  assert.equal(computeTrustLevel({ bookings: twoProblems, lastAdverseAt: null }).level, "new");
});

test("a chargeback or lost dispute resets progress", () => {
  const ten = Array.from({ length: 10 }, (_, i) => clean(i));
  assert.equal(computeTrustLevel({ bookings: ten, lastAdverseAt: new Date(2026, 11, 1) }).level, "new");
  const mixed = [...ten, clean(40), clean(41), clean(42)];
  assert.equal(computeTrustLevel({ bookings: mixed, lastAdverseAt: new Date(2026, 0, 20) }).level, "building");
});

test("payout timing follows the less trusted side", () => {
  assert.equal(lowerLevel("trusted", "new"), "new");
  const timing = planPayoutTiming({ hirer: "trusted", creator: "new", fee: 300, from: now });
  assert.equal(timing.holdDays, 7);
  assert.equal(timing.releaseAt.getTime(), now.getTime() + 7 * day);
  assert.equal(timing.reserveShare, 0);
  assert.equal(planPayoutTiming({ hirer: "trusted", creator: "trusted", fee: 5000, from: now }).holdDays, 1);
});

test("large bookings keep a reserve unless both sides are trusted", () => {
  const big = planPayoutTiming({ hirer: "building", creator: "trusted", fee: 3000, from: now });
  assert.equal(big.reserveShare, 0.2);
  assert.equal(big.reserveReleaseAt?.getTime(), big.releaseAt.getTime() + 30 * day);
  assert.equal(planPayoutTiming({ hirer: "trusted", creator: "trusted", fee: 3000, from: now }).reserveShare, 0);
  assert.equal(planPayoutTiming({ hirer: "new", creator: "new", fee: 1499, from: now }).reserveShare, 0);
});

import { FEE_TIER_WINDOW_MONTHS, FEE_TIERS, rateForSpend } from "../src/lib/fee-tiers";

test("volume pricing is a flat launch rate for now and ready for tiers", () => {
  assert.equal(FEE_TIER_WINDOW_MONTHS, 48);
  assert.equal(FEE_TIERS.length, 1);
  assert.equal(rateForSpend(0), 0.05);
  assert.equal(rateForSpend(1_000_000), 0.05);
  const tiers = [{ fromSpend: 0, rate: 0.08 }, { fromSpend: 2500, rate: 0.065 }, { fromSpend: 10000, rate: 0.05 }, { fromSpend: 30000, rate: 0.04 }];
  assert.equal(rateForSpend(0, tiers), 0.08);
  assert.equal(rateForSpend(2499.99, tiers), 0.08);
  assert.equal(rateForSpend(2500, tiers), 0.065);
  assert.equal(rateForSpend(10000, tiers), 0.05);
  assert.equal(rateForSpend(50000, tiers), 0.04);
});
