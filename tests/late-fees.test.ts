import assert from "node:assert/strict";
import test from "node:test";
import { DAY_MS, checkExtensionRequest, lateDates, lateFee, lateWindowDays, stageFee, wholeDaysLate } from "../src/lib/late-fees";

const d0 = new Date("2026-12-10T12:00:00Z");
const after = (days: number, base = d0) => new Date(base.getTime() + days * DAY_MS);

test("the late window scales with the length of the work, within limits", () => {
  assert.equal(lateWindowDays(3), 2);   // 1.5 days rounds up to 2, the minimum
  assert.equal(lateWindowDays(1), 2);
  assert.equal(lateWindowDays(10), 5);
  assert.equal(lateWindowDays(20), 10);
  assert.equal(lateWindowDays(60), 30);
  assert.equal(lateWindowDays(180), 30); // a six-month project is capped
});

test("a stage fee builds up per whole day to 20%", () => {
  assert.equal(stageFee(0, 10), 0);
  assert.equal(stageFee(1, 10), 0.02);
  assert.equal(stageFee(5, 10), 0.1);
  assert.equal(stageFee(10, 10), 0.2);
  assert.equal(stageFee(40, 10), 0.2);
  assert.equal(stageFee(2, 2), 0.2); // a 3-day project is at the full fee after 2 days
  assert.equal(stageFee(10, 30), 0.07); // 10 days late on a very long project
});

test("only whole days count", () => {
  assert.equal(wholeDaysLate(after(0.9), d0), 0);
  assert.equal(wholeDaysLate(after(1), d0), 1);
  assert.equal(wholeDaysLate(after(-2), d0), 0);
});

test("without extensions the later dates follow one window each", () => {
  const dates = lateDates(d0, [], 5);
  assert.equal(dates.d1.getTime(), after(5).getTime());
  assert.equal(dates.d2.getTime(), after(10).getTime());
});

test("accepted extensions replace the later dates", () => {
  const dates = lateDates(d0, [after(7), after(12)], 5);
  assert.equal(dates.d1.getTime(), after(7).getTime());
  assert.equal(dates.d2.getTime(), after(12).getTime());
  const one = lateDates(d0, [after(7)], 5);
  assert.equal(one.d2.getTime(), after(12).getTime()); // the second falls back to one window after the first
});

test("on time costs nothing", () => {
  const dates = lateDates(d0, [], 10);
  assert.deepEqual(lateFee({ deliveredAt: d0, dates, windowDays: 10 }), { stage: 0, lateDays: 0, percent: 0, final: false });
  assert.equal(lateFee({ deliveredAt: after(-3), dates, windowDays: 10 }).percent, 0);
});

test("stage 1: past the original date, before the first extension", () => {
  const dates = lateDates(d0, [after(10)], 10);
  const fee = lateFee({ deliveredAt: after(5), dates, windowDays: 10 });
  assert.equal(fee.stage, 1);
  assert.equal(fee.lateDays, 5);
  assert.equal(fee.percent, 0.1);
});

test("stage 2: still late after the first extension, the fee doubles", () => {
  const dates = lateDates(d0, [after(5), after(15)], 10);
  const fee = lateFee({ deliveredAt: after(8), dates, windowDays: 10 });
  assert.equal(fee.stage, 2);
  assert.equal(fee.percent, 0.32); // 8 days => 16% per stage, two stages
});

test("waiving stage 1 doesn't waive stage 2", () => {
  const dates = lateDates(d0, [after(5), after(15)], 10);
  assert.equal(lateFee({ deliveredAt: after(8), dates, windowDays: 10, waivedStages: [1] }).percent, 0.16);
  assert.equal(lateFee({ deliveredAt: after(8), dates, windowDays: 10, waivedStages: [2] }).percent, 0.16);
  assert.equal(lateFee({ deliveredAt: after(8), dates, windowDays: 10, waivedStages: [1, 2] }).percent, 0);
  // a waived stage 1 still waives it if the work is only in stage 1
  assert.equal(lateFee({ deliveredAt: after(3), dates, windowDays: 10, waivedStages: [1] }).percent, 0);
});

test("the two stages together are capped at 40%", () => {
  const dates = lateDates(d0, [after(5), after(40)], 10);
  assert.equal(lateFee({ deliveredAt: after(30), dates, windowDays: 10 }).percent, 0.4);
});

test("stage 3: past the final date is a full refund and a strike", () => {
  const dates = lateDates(d0, [after(5), after(15)], 10);
  const fee = lateFee({ deliveredAt: after(16), dates, windowDays: 10 });
  assert.deepEqual({ stage: fee.stage, percent: fee.percent, final: fee.final }, { stage: 3, percent: 1, final: true });
});

test("extension requests: rounds, limits and what is allowed", () => {
  const base = { originalDue: d0, start: after(-10), currentDue: d0, dates: lateDates(d0, [], 5), acceptedCount: 0, hasPending: false, now: after(-1) };
  assert.deepEqual(checkExtensionRequest({ ...base, newDate: after(4) }), { ok: true, round: 1 });
  assert.deepEqual(checkExtensionRequest({ ...base, newDate: after(4), acceptedCount: 1 }), { ok: true, round: 2 });
  assert.equal(checkExtensionRequest({ ...base, newDate: after(4), acceptedCount: 2 }).ok, false);
  assert.equal(checkExtensionRequest({ ...base, newDate: after(4), hasPending: true }).ok, false);
  assert.equal(checkExtensionRequest({ ...base, newDate: after(-1) }).ok, false);
  assert.equal(checkExtensionRequest({ ...base, newDate: after(11) }).ok, false); // longer than the original 10 days
  assert.equal(checkExtensionRequest({ ...base, newDate: after(10) }).ok, true);
  assert.equal(checkExtensionRequest({ ...base, newDate: after(4), now: after(30) }).ok, false); // past the final date
});
