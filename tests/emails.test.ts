import assert from "node:assert/strict";
import test from "node:test";
import { emailBuilders } from "../src/lib/email-templates";
import { escapeEmailHtml, inlineMarkup, renderEmail, renderEmailText } from "../src/lib/email-layout";

import { emailSamples as samples, sampleDate as date } from "../src/lib/email-samples";

test("every email renders HTML and text, with a heading, a subject and no em dashes", () => {
  for (const [name, built] of Object.entries(samples)) {
    const html = renderEmail(built.content);
    const text = renderEmailText(built.content);
    assert.ok(built.subject.length > 0, `${name} subject`);
    assert.ok(html.includes(escapeEmailHtml(built.content.heading)), `${name} heading in html`);
    assert.ok(text.startsWith(built.content.heading), `${name} heading in text`);
    assert.ok(!html.includes("—") && !text.includes("—") && !built.subject.includes("—"), `${name} has no em dash`);
    if (built.content.button) {
      assert.ok(text.includes(built.content.button.url), `${name} text has the button link`);
      assert.ok(html.includes(escapeEmailHtml(built.content.button.url)), `${name} html has the button link`);
    }
    assert.ok(!/undefined|NaN|\[object/.test(html + text), `${name} has no placeholder junk`);
  }
});

test("user-supplied text is escaped in HTML and kept readable in text", () => {
  const evil = emailBuilders.disputeFiled({ otherPartyName: "<script>alert(1)</script>", bookingTitle: `"><img src=x onerror=alert(1)>`, reason: "<b>pay me</b> & more", responseDeadline: date });
  const html = renderEmail(evil.content);
  assert.ok(!html.includes("<script>") && !html.includes("<img src=x") && !html.includes("<b>pay me</b>"));
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(renderEmailText(evil.content).includes("<b>pay me</b> & more"));
});

test("bold markers become emphasis only on text that was escaped first", () => {
  assert.equal(inlineMarkup("**a<b>**"), `<strong style="color:#eef1ea;font-weight:600;">a&lt;b&gt;</strong>`);
  assert.equal(inlineMarkup("plain & simple"), "plain &amp; simple");
});

test("emails go to the right dashboard for each role", () => {
  assert.ok(samples.cancelledClient.content.button!.url.endsWith("/venue/bookings"));
  assert.ok(samples.cancelledCreator.content.button!.url.endsWith("/musician/bookings"));
  assert.ok(samples.disputeFiled.content.button!.url.endsWith("/musician/bookings"));
});

test("a cancelled booking tells each side what happens to the money", () => {
  const client = renderEmailText(samples.cancelledClient.content);
  assert.ok(client.includes("Refund:") && client.includes("52,50") || client.includes("52.50"));
  assert.ok(client.includes("not refundable"));
  assert.ok(renderEmailText(samples.cancelledCreator.content).includes("You receive:"));
});

test("the HTML carries a preheader and a dark-mode-safe structure", () => {
  const html = renderEmail(samples.bookingRequest.content);
  assert.ok(html.includes('name="color-scheme"'));
  assert.ok(html.includes("display:none;max-height:0"));
  assert.ok(html.includes("#141614") && html.includes("#a9c26f") && html.includes("#ff8b3d"));
});
