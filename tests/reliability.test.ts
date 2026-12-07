import assert from "node:assert/strict";
import test from "node:test";
import { computeReliability } from "../src/lib/reliability";

const base = { counted: 8, completed: 8, cancelledByCreator: 0, lateFees: Array(8).fill(0), responseHours: Array(8).fill(2), activeStrikes: 0 };

test("no score until enough bookings", () => {
  assert.equal(computeReliability({ ...base, counted: 4, completed: 4 }), null);
  assert.equal(computeReliability(base), 100);
});
test("lateness, cancellations, slow replies and strikes lower the score", () => {
  assert.ok(computeReliability({ ...base, lateFees: [0.2, 0.2, 0, 0, 0, 0, 0, 0] })! < 100);
  assert.equal(computeReliability({ ...base, completed: 6, cancelledByCreator: 2 }), 95);
  assert.ok(computeReliability({ ...base, responseHours: Array(8).fill(60) })! < 90);
  assert.equal(computeReliability({ ...base, activeStrikes: 1 }), 95);
});
test("parts without data are left out", () => {
  assert.equal(computeReliability({ ...base, lateFees: [], responseHours: [] }), 100);
});
