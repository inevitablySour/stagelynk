/**
 * Message text rules that are safe to use in the browser as well as on the server.
 * See lib/message-safety.ts for the server-side protections.
 */

export const MAX_MESSAGE_LENGTH = 4000;

// Bidi embeddings/overrides/isolates, zero-width and other invisible format characters.
const INVISIBLE = /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF\u00AD]/g;
// Control characters other than tab and newline.
const CONTROL = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F]/g;

export function cleanMessage(input: string): string {
  return input
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(INVISIBLE, "")
    .replace(CONTROL, "")
    .replace(/\n{4,}/g, "\n\n\n")
    .trim();
}

/** A link we're willing to make clickable, or null to show the text as plain text. */
export function safeLink(text: string): { href: string; host: string } | null {
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  // user:pass@host is a classic way to disguise where a link really goes.
  if (url.username || url.password) return null;
  if (text.length > 2000) return null;
  return { href: url.href, host: url.hostname.replace(/^www\./, "") };
}
