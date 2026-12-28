import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { breachCount, isBreachedPassword } from "../src/lib/breached-password";

const sha1 = (s: string) => createHash("sha1").update(s).digest("hex").toUpperCase();

function fakeFetch(body: string, status = 200) {
  const urls: string[] = [];
  const impl = (async (url: string | URL | Request) => {
    urls.push(String(url));
    return new Response(body, { status });
  }) as typeof fetch;
  return { impl, urls };
}

test("only the five-character hash prefix is sent, and a listed suffix counts as breached", async () => {
  const hash = sha1("hunter2hunter2");
  const { impl, urls } = fakeFetch(`0000000000000000000000000000000000A:0\r\n${hash.slice(5)}:42\r\n`);
  assert.equal(await breachCount("hunter2hunter2", impl), 42);
  assert.deepEqual(urls, [`https://api.pwnedpasswords.com/range/${hash.slice(0, 5)}`]);
  assert.ok(!urls[0].includes("hunter2"));
  assert.equal(await isBreachedPassword("hunter2hunter2", impl), true);
});

test("a padding line with count 0 is not a breach", async () => {
  const hash = sha1("a-long-unusual-passphrase");
  const { impl } = fakeFetch(`${hash.slice(5)}:0\r\n`);
  assert.equal(await isBreachedPassword("a-long-unusual-passphrase", impl), false);
});

test("an unlisted password is fine", async () => {
  const { impl } = fakeFetch("0000000000000000000000000000000000A:3\r\n");
  assert.equal(await breachCount("whatever-else", impl), 0);
});

test("if the service fails, sign-up carries on", async () => {
  const { impl } = fakeFetch("down", 503);
  assert.equal(await breachCount("password", impl), null);
  assert.equal(await isBreachedPassword("password", impl), false);
  const throwing = (async () => { throw new Error("network"); }) as typeof fetch;
  assert.equal(await isBreachedPassword("password", throwing), false);
});
