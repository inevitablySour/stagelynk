import assert from "node:assert/strict";
import test from "node:test";
import { privateFilesSchema, safeExternalLink, MAX_PRIVATE_FILES } from "../src/lib/private-file-links";

test("private file links must be plain https links", () => {
  assert.equal(safeExternalLink(" https://drive.google.com/drive/folders/abc "), "https://drive.google.com/drive/folders/abc");
  assert.equal(safeExternalLink("http://drive.google.com/x"), null);
  assert.equal(safeExternalLink("javascript:alert(1)"), null);
  assert.equal(safeExternalLink("https://user:pass@example.com/x"), null);
  assert.equal(safeExternalLink("https://localhost/x"), null);
  assert.equal(safeExternalLink("not a link"), null);
});

test("private files need a title and a safe link, and are capped", () => {
  const ok = privateFilesSchema.safeParse({ files: [{ title: " Stems ", url: "https://www.dropbox.com/s/abc" }] });
  assert.ok(ok.success);
  assert.equal(ok.data.files[0].title, "Stems");
  assert.equal(ok.data.files[0].description, "");
  assert.equal(privateFilesSchema.safeParse({ files: [{ title: "", url: "https://www.dropbox.com/s/abc" }] }).success, false);
  assert.equal(privateFilesSchema.safeParse({ files: [{ title: "x", url: "ftp://example.com/a" }] }).success, false);
  const many = Array.from({ length: MAX_PRIVATE_FILES + 1 }, (_, i) => ({ title: `f${i}`, url: "https://example.com/a" }));
  assert.equal(privateFilesSchema.safeParse({ files: many }).success, false);
});

test("who may see private files: owner, paid booking, mutual match, nobody else", async () => {
  const calls: { model: string; args: unknown }[] = [];
  let bookingFound = false, matchFound = false;
  // src/lib/db.ts reuses a client stored on globalThis, so a stand-in placed there first is what the code queries.
  const store = globalThis as unknown as { prisma?: unknown };
  const realClient = store.prisma;
  store.prisma = {
    booking: { findFirst: async (args: unknown) => { calls.push({ model: "booking", args }); return bookingFound ? { id: "b" } : null; } },
    musicianProfile: { findUnique: async () => ({ id: "viewer-profile" }) },
    p2PMatch: { findFirst: async (args: unknown) => { calls.push({ model: "match", args }); return matchFound ? { id: "m" } : null; } },
  };
  const { privateFileAccess } = await import("../src/lib/private-files");
  const creative = { id: "creative-profile", userId: "creative-user" };

  assert.equal(await privateFileAccess(null, creative), null);
  assert.equal(await privateFileAccess({ id: "creative-user", role: "musician" }, creative), "owner");
  assert.equal(await privateFileAccess({ id: "admin", role: "admin" }, creative), null);

  assert.equal(await privateFileAccess({ id: "client", role: "venue" }, creative), null);
  bookingFound = true;
  assert.equal(await privateFileAccess({ id: "client", role: "venue" }, creative), "booking");
  assert.deepEqual(calls.at(-1), { model: "booking", args: { where: { musicianId: "creative-profile", venue: { userId: "client" }, paymentStatus: { in: ["paid", "partially_refunded"] } }, select: { id: true } } });

  assert.equal(await privateFileAccess({ id: "other", role: "musician" }, creative), null);
  matchFound = true;
  assert.equal(await privateFileAccess({ id: "other", role: "musician" }, creative), "match");
  assert.deepEqual((calls.at(-1)!.args as { where: unknown }).where, { status: "mutual", OR: [{ musicianAId: "viewer-profile", musicianBId: "creative-profile" }, { musicianAId: "creative-profile", musicianBId: "viewer-profile" }] });
  store.prisma = realClient;
});
