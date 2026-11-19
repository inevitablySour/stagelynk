import assert from "node:assert/strict";
import test from "node:test";
import { clampStart, computePeaks, encodeWav } from "../src/lib/audio-clip";
import { storedFileFromUrl } from "../src/lib/storage-paths";

test("encodeWav writes a valid mono 16-bit header", () => {
  const wav = encodeWav(new Float32Array([0, 1, -1, 0.5]), 24000);
  const view = new DataView(wav);
  const tag = (o: number) => String.fromCharCode(view.getUint8(o), view.getUint8(o + 1), view.getUint8(o + 2), view.getUint8(o + 3));
  assert.equal(wav.byteLength, 44 + 8);
  assert.equal(tag(0), "RIFF"); assert.equal(tag(8), "WAVE"); assert.equal(tag(36), "data");
  assert.equal(view.getUint16(22, true), 1); assert.equal(view.getUint32(24, true), 24000); assert.equal(view.getUint16(34, true), 16);
  assert.equal(view.getInt16(46, true), 32767); assert.equal(view.getInt16(48, true), -32768);
});

test("clampStart keeps the window inside the track", () => {
  assert.equal(clampStart(-5, 30, 200), 0);
  assert.equal(clampStart(190, 30, 200), 170);
  assert.equal(clampStart(10, 30, 20), 0);
  assert.equal(clampStart(50, 30, 200), 50);
});

test("computePeaks normalises to 1", () => {
  const peaks = computePeaks(new Float32Array(1000).map((_, i) => (i < 500 ? 0.1 : 0.4)), 10);
  assert.equal(peaks.length, 10);
  assert.equal(Math.max(...peaks), 1);
});

test("storedFileFromUrl only recognises our own bucket URLs", () => {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://example.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_URL = base;
  assert.deepEqual(storedFileFromUrl(`${base}/storage/v1/object/public/release-audio/user1/track-1.wav`), { bucket: "release-audio", path: "user1/track-1.wav" });
  assert.equal(storedFileFromUrl(`${base}/storage/v1/object/public/other-bucket/user1/a.png`), null);
  assert.equal(storedFileFromUrl("https://evil.com/storage/v1/object/public/release-audio/user1/a.wav"), null);
  assert.equal(storedFileFromUrl(`${base}/storage/v1/object/public/release-audio/../secret`), null);
  assert.equal(storedFileFromUrl(null), null);
});
