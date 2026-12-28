import { prisma } from "@/lib/db";

/**
 * Keeps messages from being used against the site or its users.
 *
 * - Text is cleaned before it's stored: invisible characters, bidirectional overrides
 *   (used to disguise links and file names) and control characters are removed.
 *   Messages are only ever rendered as text, never as HTML, so they can't run script.
 * - Links are shown only for plain http(s) addresses without embedded credentials, and
 *   with their real host visible (see safeLink).
 * - Senders are rate limited, so an account can't flood people or the database.
 * - Writes must come from this site (sameOrigin), on top of the session cookie.
 */

export { MAX_MESSAGE_LENGTH, cleanMessage, safeLink } from "@/lib/message-text";

export const SEND_LIMITS = { perMinute: 20, perHour: 300 } as const;

/** An error message when the sender has sent too much recently, otherwise null. */
export async function checkSendRate(senderId: string, now = new Date()): Promise<string | null> {
  const [lastMinute, lastHour] = await Promise.all([
    prisma.message.count({ where: { senderId, createdAt: { gt: new Date(now.getTime() - 60_000) } } }),
    prisma.message.count({ where: { senderId, createdAt: { gt: new Date(now.getTime() - 3_600_000) } } }),
  ]);
  if (lastMinute >= SEND_LIMITS.perMinute) return "You're sending messages very quickly. Wait a minute and try again.";
  if (lastHour >= SEND_LIMITS.perHour) return "You've reached the hourly message limit. Try again later.";
  return null;
}

/**
 * True when a state-changing request comes from this site. Browsers always send Origin on
 * cross-site POSTs, so a missing header means a same-site or non-browser request.
 */
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  const allowed = new Set<string>();
  for (const value of [process.env.AUTH_URL, process.env.NEXTAUTH_URL, process.env.NEXT_PUBLIC_APP_URL]) {
    if (!value) continue;
    try { allowed.add(new URL(value).origin); } catch { /* ignore malformed config */ }
  }
  try { allowed.add(new URL(request.url).origin); } catch { /* ignore */ }
  return allowed.has(origin);
}
