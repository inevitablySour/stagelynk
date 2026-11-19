import { APP_NAME } from "@/config";

/**
 * Email design system. Every transactional email is described once as an
 * `EmailContent` and rendered both as HTML (dark charcoal, olive and orange,
 * like the site) and as plain text, so the two can never drift apart.
 *
 * Email clients support very little CSS, so the markup is table based with
 * inline styles and `bgcolor` attributes. Nothing depends on images.
 */

export const EMAIL_COLORS = {
  page: "#141614",
  card: "#1e2220",
  panel: "#272c29",
  line: "#343b37",
  ink: "#eef1ea",
  body: "#c9d0c7",
  muted: "#8f988e",
  brand: "#a9c26f",
  brandInk: "#141614",
  accent: "#ff8b3d",
} as const;

const C = EMAIL_COLORS;
const FONT = "Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

export function escapeEmailHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

export interface EmailButton {
  label: string;
  url: string;
}

export interface EmailFact {
  label: string;
  value: string;
}

export interface EmailContent {
  /** Small label above the heading, such as "Bookings". */
  eyebrow?: string;
  heading: string;
  /** Hidden preview text shown next to the subject in inboxes. */
  preheader?: string;
  /**
   * Paragraphs as plain text. They are escaped for you, and **double asterisks**
   * make text bold, so pass user-supplied names in as they are.
   */
  paragraphs: string[];
  /** Key details shown in a panel, such as the date and amount. */
  facts?: EmailFact[];
  /** A call-out for security or payment notices. */
  notice?: { tone: "info" | "warning"; text: string };
  button?: EmailButton;
  /** Small print under the button. Replaces the default reason line. */
  footnote?: string;
}

/** Escapes text and turns **bold** markers into <strong>. */
export function inlineMarkup(text: string) {
  return escapeEmailHtml(text).replace(/\*\*(.+?)\*\*/g, `<strong style="color:${C.ink};font-weight:600;">$1</strong>`);
}

const stripMarkup = (text: string) => text.replace(/\*\*(.+?)\*\*/g, "$1");

function siteOrigin() {
  return new URL(process.env.AUTH_URL ?? process.env.NEXTAUTH_URL ?? "https://www.indiecentral.eu").origin;
}

function renderFacts(facts: EmailFact[]) {
  const rows = facts
    .map(
      (fact, index) => `<tr>
          <td style="padding:12px 16px;${index > 0 ? `border-top:1px solid ${C.line};` : ""}font-family:${FONT};font-size:13px;color:${C.muted};">${escapeEmailHtml(fact.label)}</td>
          <td align="right" style="padding:12px 16px;${index > 0 ? `border-top:1px solid ${C.line};` : ""}font-family:${FONT};font-size:15px;font-weight:600;color:${C.ink};">${escapeEmailHtml(fact.value)}</td>
        </tr>`
    )
    .join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${C.panel}" style="margin:24px 0 0;background-color:${C.panel};border:1px solid ${C.line};border-radius:12px;">${rows}</table>`;
}

function renderNotice(notice: NonNullable<EmailContent["notice"]>) {
  const bar = notice.tone === "warning" ? C.accent : C.brand;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:24px 0 0;"><tr>
      <td width="4" bgcolor="${bar}" style="background-color:${bar};border-radius:4px;font-size:0;line-height:0;">&nbsp;</td>
      <td bgcolor="${C.panel}" style="background-color:${C.panel};padding:14px 16px;border-radius:0 12px 12px 0;font-family:${FONT};font-size:14px;line-height:1.6;color:${C.body};">${inlineMarkup(notice.text)}</td>
    </tr></table>`;
}

function renderButton(button: EmailButton) {
  const url = escapeEmailHtml(button.url);
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:28px 0 0;"><tr>
      <td bgcolor="${C.brand}" style="background-color:${C.brand};border-radius:10px;">
        <a href="${url}" style="display:inline-block;padding:14px 28px;font-family:${FONT};font-size:15px;font-weight:700;color:${C.brandInk};text-decoration:none;border-radius:10px;">${escapeEmailHtml(button.label)}</a>
      </td>
    </tr></table>
    <p style="margin:16px 0 0;font-family:${FONT};font-size:12px;line-height:1.6;color:${C.muted};">Button not working? Paste this link into your browser:<br /><a href="${url}" style="color:${C.brand};word-break:break-all;">${url}</a></p>`;
}

/** Renders the HTML version of an email. */
export function renderEmail(content: EmailContent): string {
  const origin = siteOrigin();
  const preheader = content.preheader ?? stripMarkup(content.paragraphs[0] ?? "");
  const paragraphs = content.paragraphs
    .map((text) => `<p style="margin:0 0 14px;font-family:${FONT};font-size:15px;line-height:1.7;color:${C.body};">${inlineMarkup(text)}</p>`)
    .join("");
  const footnote = content.footnote ?? `You're receiving this because of activity on your ${APP_NAME} account.`;

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="color-scheme" content="dark light" />
    <meta name="supported-color-schemes" content="dark light" />
    <title>${escapeEmailHtml(content.heading)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:${C.page};" bgcolor="${C.page}">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${C.page};font-size:1px;line-height:1px;">${escapeEmailHtml(preheader)}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${C.page}" style="background-color:${C.page};">
      <tr>
        <td align="center" style="padding:40px 16px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;">
            <tr>
              <td style="padding:0 4px 24px;">
                <table role="presentation" cellpadding="0" cellspacing="0"><tr>
                  <td width="34" height="34" align="center" valign="middle" bgcolor="${C.brand}" style="background-color:${C.brand};border-radius:9px;font-family:${FONT};font-size:17px;line-height:34px;color:${C.brandInk};">&#9834;</td>
                  <td style="padding-left:10px;font-family:${FONT};font-size:19px;font-weight:700;letter-spacing:-0.2px;"><span style="color:${C.brand};">Indie</span><span style="color:${C.accent};">Central</span></td>
                </tr></table>
              </td>
            </tr>
            <tr>
              <td bgcolor="${C.card}" style="background-color:${C.card};border:1px solid ${C.line};border-radius:18px;padding:36px 32px;">
                ${content.eyebrow ? `<p style="margin:0 0 10px;font-family:${FONT};font-size:11px;font-weight:700;letter-spacing:1.6px;text-transform:uppercase;color:${C.brand};">${escapeEmailHtml(content.eyebrow)}</p>` : ""}
                <h1 style="margin:0 0 18px;font-family:${FONT};font-size:25px;line-height:1.25;font-weight:700;letter-spacing:-0.3px;color:${C.ink};">${escapeEmailHtml(content.heading)}</h1>
                ${paragraphs}
                ${content.facts?.length ? renderFacts(content.facts) : ""}
                ${content.notice ? renderNotice(content.notice) : ""}
                ${content.button ? renderButton(content.button) : ""}
              </td>
            </tr>
            <tr>
              <td style="padding:24px 8px 0;font-family:${FONT};font-size:12px;line-height:1.7;color:${C.muted};">
                <p style="margin:0 0 10px;">${escapeEmailHtml(footnote)}</p>
                <p style="margin:0;">
                  <a href="${origin}/contact" style="color:${C.muted};text-decoration:underline;">Help</a>
                  &nbsp;&middot;&nbsp;
                  <a href="${origin}/terms" style="color:${C.muted};text-decoration:underline;">Terms</a>
                  &nbsp;&middot;&nbsp;
                  <a href="${origin}/privacy" style="color:${C.muted};text-decoration:underline;">Privacy</a>
                </p>
                <p style="margin:10px 0 0;color:${C.muted};">&copy; ${new Date().getFullYear()} ${APP_NAME}</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

/** Renders the plain-text version of an email from the same content. */
export function renderEmailText(content: EmailContent): string {
  const lines: string[] = [content.heading, ""];
  for (const paragraph of content.paragraphs) lines.push(stripMarkup(paragraph), "");
  if (content.facts?.length) {
    for (const fact of content.facts) lines.push(`${fact.label}: ${fact.value}`);
    lines.push("");
  }
  if (content.notice) lines.push(stripMarkup(content.notice.text), "");
  if (content.button) lines.push(`${content.button.label}: ${content.button.url}`, "");
  lines.push("--", content.footnote ?? `You're receiving this because of activity on your ${APP_NAME} account.`);
  return lines.join("\n");
}

/** Backwards-compatible wrapper for callers that still pass ready-made HTML. */
export function renderEmailHtml(options: { heading: string; bodyHtml: string; button?: EmailButton; footerNote?: string }) {
  const html = renderEmail({ heading: options.heading, paragraphs: [], button: options.button, footnote: options.footerNote });
  return html.replace(`</h1>`, `</h1><div style="font-family:${FONT};font-size:15px;line-height:1.7;color:${C.body};">${options.bodyHtml}</div>`);
}
