import assert from "node:assert/strict";
import test from "node:test";
import { Prisma } from "@prisma/client";
import { safeCallbackPath } from "../src/lib/safe-redirect";
import { artistCallBudgetLabel } from "../src/lib/artist-call-options";
import { musicianCompletion } from "../src/lib/profile-completion";

// src/lib/db.ts reuses a client stored on globalThis. A stand-in placed there before
// any database module is imported is what the code below queries.
type Handler = (args: any) => unknown; // eslint-disable-line @typescript-eslint/no-explicit-any
const handlers: Record<string, Handler> = {};
const calls: { op: string; args: unknown }[] = [];
const model = (name: string) => new Proxy({}, {
  get: (_t, op: string) => async (args: unknown) => {
    calls.push({ op: `${name}.${op}`, args });
    const handler = handlers[`${name}.${op}`];
    if (!handler) throw new Error(`No stub for ${name}.${op}`);
    return handler(args);
  },
});
const store = globalThis as unknown as { prisma?: unknown };
const realClient = store.prisma;
store.prisma = new Proxy({}, { get: (_t, name: string) => model(name) });
test.after(() => { store.prisma = realClient; });

const shareLinks = import("../src/lib/share-links");
const endorsements = import("../src/lib/endorsements");
const artistCalls = import("../src/lib/artist-calls");

test("handles are made from the stage name and stay URL-safe", async () => {
  const { slugifyHandle, handleCandidates } = await shareLinks;
  assert.equal(slugifyHandle("Beyoncé & The Band!"), "beyonce-the-band");
  assert.equal(slugifyHandle("  DJ  Nova__Eclipse  "), "dj-nova-eclipse");
  assert.equal(slugifyHandle("東京"), "");
  const long = slugifyHandle("The Extraordinarily Long Name Of A Touring Brass Collective");
  assert.ok(long.length <= 30 && !long.endsWith("-"));
  const candidates = handleCandidates("東京");
  assert.equal(candidates[0], "creative");
  for (const handle of handleCandidates("The Extraordinarily Long Name Of A Touring Brass Collective")) {
    assert.match(handle, /^[a-z0-9]+(-[a-z0-9]+)*$/);
    assert.ok(handle.length <= 30, handle);
  }
});

test("share codes avoid characters that are easy to misread", async () => {
  const { newShareCode } = await shareLinks;
  for (let i = 0; i < 200; i++) assert.match(newShareCode(), /^[2-9a-hjkmnp-z]{7}$/);
});

test("a creative's handle is claimed once and skips taken ones", async () => {
  const { ensureShareHandle } = await shareLinks;
  assert.equal(await ensureShareHandle({ id: "p1", stageName: "Nova", shareHandle: "nova" }), "nova");

  const taken = new Set(["nova", "nova-2"]);
  handlers["musicianProfile.updateMany"] = ({ data }) => {
    if (taken.has(data.shareHandle)) throw new Prisma.PrismaClientKnownRequestError("Unique constraint failed", { code: "P2002", clientVersion: "test" });
    return { count: 1 };
  };
  calls.length = 0;
  assert.equal(await ensureShareHandle({ id: "p1", stageName: "Nova", shareHandle: null }), "nova-3");
  // Only an empty handle is ever filled, so a link already handed out can't change.
  assert.deepEqual((calls.at(-1)!.args as { where: unknown }).where, { id: "p1", shareHandle: null });
});

test("after login, only paths on this site are followed", () => {
  assert.equal(safeCallbackPath("/creative/jobs?apply=abc123"), "/creative/jobs?apply=abc123");
  assert.equal(safeCallbackPath("/endorse/Xy_-9"), "/endorse/Xy_-9");
  for (const bad of ["https://evil.example/", "//evil.example/x", "/\\evil.example", "javascript:alert(1)", "/a\nb", "musician", "", null, undefined]) {
    assert.equal(safeCallbackPath(bad), null, String(bad));
  }
});

test("budgets on creatives' calls: shown, hidden, or not applicable", async () => {
  const call = { dealType: "rate" as const, budgetMin: 150, budgetMax: 300, hideBudget: false };
  assert.equal(artistCallBudgetLabel(call), "€150 – €300");
  assert.equal(artistCallBudgetLabel({ ...call, budgetMax: null }), "From €150");
  assert.equal(artistCallBudgetLabel({ ...call, budgetMin: null }), "Up to €300");
  assert.equal(artistCallBudgetLabel({ ...call, hideBudget: true }), "Discuss with the creative");
  assert.equal(artistCallBudgetLabel({ ...call, dealType: "split_credit" }), null);

  const { serializeArtistCall } = await artistCalls;
  const row = {
    id: "c1", posterId: "p1", title: "Cellist for an EP", roleSlug: "x", genreSlug: null, timeline: "November", dealType: "rate" as const,
    dealDetails: "", budgetMin: 150, budgetMax: 300, hideBudget: true, description: "Ambient strings", status: "published" as const,
    createdAt: new Date(), updatedAt: new Date(), poster: { id: "p1", stageName: "Nova", profileImage: null, location: "Ghent" }, _count: { applications: 0 },
  };
  const publicView = serializeArtistCall(row);
  assert.equal(publicView.budgetMin, null);
  assert.equal(publicView.budgetMax, null);
  assert.equal(publicView.budgetLabel, "Discuss with the creative");
  const ownerView = serializeArtistCall(row, { forOwner: true });
  assert.equal(ownerView.budgetMin, 150);
  assert.equal(ownerView.budgetMax, 300);
});

test("sharing the profile is the last checklist step", () => {
  const base = { location: "Ghent", bio: "x".repeat(50), profileImage: "p.jpg", categoryCount: 1, genreCount: 1, socialLinks: { web: "https://a.example" }, albumCount: 0, performanceFee: 200, hourlyFee: null, dayFee: null, riderCount: 1, payoutsReady: true };
  const before = musicianCompletion(base);
  assert.equal(before.steps.at(-1)?.key, "share");
  assert.equal(before.next?.key, "share");
  assert.equal(before.next?.href, "/creative#share-profile");
  assert.equal(musicianCompletion({ ...base, profileShared: true }).next, null);
});

test("an endorsement asked about one work is tied to it, once per person", async () => {
  const { submitEndorsement } = await endorsements;
  const invite = {
    id: "inv1", musicianId: "m1", token: "tok", audience: "members", label: "", workId: "w1", expiresAt: new Date(Date.now() + 86_400_000), revokedAt: null,
    musician: { id: "m1", stageName: "Nova", userId: "artist-user", user: { deletedAt: null } },
    work: { id: "w1", title: "Night Drive", url: "https://vimeo.com/1", year: 2026, role: "Director" },
  };
  let existing: { id: string } | null = null;
  handlers["endorsementInvite.findUnique"] = () => invite;
  handlers["endorsement.findFirst"] = () => existing;
  handlers["endorsement.count"] = () => 0;
  handlers["booking.count"] = () => 0;
  handlers["endorsement.create"] = ({ data }) => data;
  calls.length = 0;

  const created = await submitEndorsement("tok", { role: "", relationship: "", message: "Beautifully paced, and a joy to work on." }, { id: "fan-user", name: "Sam" }) as unknown as { workId: string; workTitle: string };
  assert.equal(created.workId, "w1");
  assert.equal(created.workTitle, "Night Drive");
  const duplicateCheck = calls.find((c) => c.op === "endorsement.findFirst")!.args as { where: Record<string, unknown> };
  assert.deepEqual(duplicateCheck.where, { musicianId: "m1", endorserUserId: "fan-user", workId: "w1" });

  existing = { id: "e1" };
  await assert.rejects(
    submitEndorsement("tok", { role: "", relationship: "", message: "Beautifully paced, and a joy to work on." }, { id: "fan-user", name: "Sam" }),
    /already endorsed this work/,
  );
});

test("new endorsement links are short but unguessable", async () => {
  const { newInviteToken } = await endorsements;
  const token = newInviteToken();
  assert.match(token, /^[A-Za-z0-9_-]{12}$/);
  assert.notEqual(token, newInviteToken());
});
