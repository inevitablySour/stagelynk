import assert from "node:assert/strict";
import test from "node:test";
import { randomBytes } from "node:crypto";
import { decryptMessage, encryptMessage, isEncrypted, UNREADABLE } from "../src/lib/message-crypto";
import { cleanMessage, safeLink } from "../src/lib/message-text";
import { sameOrigin } from "../src/lib/message-safety";
import { CONTACT_HIDDEN, hidesContacts, maskContacts, presentMessage } from "../src/lib/conversations";

test("messages are stored encrypted and read back exactly", () => {
  const plain = "Soundcheck at 18:00, load-in round the back. Ça va? 🎸";
  const stored = encryptMessage(plain, "conv_a");
  assert.ok(isEncrypted(stored));
  assert.ok(!stored.includes("Soundcheck"));
  assert.equal(decryptMessage(stored, "conv_a"), plain);
});

test("the same text encrypts differently every time", () => {
  assert.notEqual(encryptMessage("hello", "conv_a"), encryptMessage("hello", "conv_a"));
});

test("a stored message can't be moved to another conversation or altered", () => {
  const stored = encryptMessage("pay me here", "conv_a");
  assert.equal(decryptMessage(stored, "conv_b"), UNREADABLE);
  const [prefix, v, iv, tag, ct] = stored.split(":");
  const flipped = Buffer.from(ct, "base64url");
  flipped[0] ^= 1;
  assert.equal(decryptMessage([prefix, v, iv, tag, flipped.toString("base64url")].join(":"), "conv_a"), UNREADABLE);
});

test("a different key can't read the messages", () => {
  const stored = encryptMessage("secret plan", "conv_a");
  const original = process.env.MESSAGE_ENCRYPTION_KEY;
  process.env.MESSAGE_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  try {
    assert.equal(decryptMessage(stored, "conv_a"), UNREADABLE);
  } finally {
    process.env.MESSAGE_ENCRYPTION_KEY = original;
  }
});

test("rows from before encryption still read until the backfill runs", () => {
  assert.equal(decryptMessage("plain old message", "conv_a"), "plain old message");
});

test("invisible, direction-flipping and control characters are stripped", () => {
  // U+202E reverses text so "evil.exe" can pose as "exe.live"; U+200B hides inside words.
  assert.equal(cleanMessage("in‮voice​.pdf"), "invoice.pdf");
  assert.equal(cleanMessage("a\u0000b\u0007c"), "abc");
  assert.equal(cleanMessage("  hi\r\nthere\n\n\n\n\n\nbye  "), "hi\nthere\n\n\nbye");
});

test("only plain http(s) links become clickable, with their real host shown", () => {
  assert.deepEqual(safeLink("https://www.example.com/set"), { href: "https://www.example.com/set", host: "example.com" });
  assert.equal(safeLink("javascript:alert(1)"), null);
  assert.equal(safeLink("data:text/html,<script>alert(1)</script>"), null);
  // Credentials in a link are used to disguise its destination.
  assert.equal(safeLink("https://paypal.com@evil.example/login"), null);
  assert.equal(safeLink("not a link"), null);
});

test("writes from another website are refused", () => {
  process.env.AUTH_URL = "https://www.indiecentral.eu";
  const post = (origin?: string) => new Request("https://www.indiecentral.eu/api/conversations/x/messages", { method: "POST", headers: origin ? { origin } : {} });
  assert.equal(sameOrigin(post("https://www.indiecentral.eu")), true);
  assert.equal(sameOrigin(post("https://evil.example")), false);
  assert.equal(sameOrigin(post()), true);
});

test("emails and phone numbers are hidden, dates, times and prices are not", () => {
  const { body, masked } = maskContacts("Email me at jo.bloggs+gigs@example.ie or call +353 87 123 4567");
  assert.equal(masked, true);
  assert.equal(body, `Email me at ${CONTACT_HIDDEN} or call ${CONTACT_HIDDEN}`);
  assert.equal(maskContacts("jo (at) example (dot) com").masked, true);
  assert.equal(maskContacts("087-1234567").masked, true);
  const safe = "Saturday 14 Dec 2026, 20:00-22:00, fee €1,250. Postcode D02 X285.";
  assert.deepEqual(maskContacts(safe), { body: safe, masked: false });
});

test("contact details are hidden only in unpaid booking threads", () => {
  assert.equal(hidesContacts({ kind: "booking", booking: { paymentStatus: "authorized" } }), true);
  assert.equal(hidesContacts({ kind: "booking", booking: { paymentStatus: "pending" } }), true);
  assert.equal(hidesContacts({ kind: "booking", booking: { paymentStatus: "paid" } }), false);
  assert.equal(hidesContacts({ kind: "booking", booking: { paymentStatus: "partially_refunded" } }), false);
  assert.equal(hidesContacts({ kind: "p2p_match", booking: null }), false);
});

test("reading a message decrypts, then masks when the booking isn't paid", () => {
  const stored = { conversationId: "conv_a", body: encryptMessage("ring me on 0871234567", "conv_a") };
  assert.equal(presentMessage(stored, true).body, `ring me on ${CONTACT_HIDDEN}`);
  assert.equal(presentMessage(stored, false).body, "ring me on 0871234567");
});
