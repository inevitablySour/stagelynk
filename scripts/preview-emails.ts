/**
 * Writes every email as an HTML file so you can open them in a browser.
 *
 *   npx tsx scripts/preview-emails.ts [outputDir]     (default: ./email-previews)
 */
import fs from "node:fs";
import path from "node:path";
import { emailSamples } from "../src/lib/email-samples";
import { renderEmail } from "../src/lib/email-layout";

const out = path.resolve(process.argv[2] ?? "email-previews");
fs.mkdirSync(out, { recursive: true });
for (const [name, built] of Object.entries(emailSamples)) fs.writeFileSync(path.join(out, `${name}.html`), renderEmail(built.content));
fs.writeFileSync(path.join(out, "index.html"), `<!doctype html><meta charset="utf-8"><title>Email previews</title><body style="font-family:sans-serif;background:#141614;color:#eef1ea;padding:24px"><h1>Email previews</h1><ul>${Object.keys(emailSamples).map((n) => `<li><a style="color:#a9c26f" href="${n}.html">${n}</a></li>`).join("")}</ul></body>`);
console.log(`Wrote ${Object.keys(emailSamples).length} emails to ${out}`);
