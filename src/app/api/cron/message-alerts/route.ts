import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getLogger } from "@/lib/logger";
import { sendUnreadMessagesEmail } from "@/lib/email-templates";

const log = getLogger("cron-message-alerts");

const MINUTE = 60_000;
/** A message must stay unread this long before we email about it. */
const UNREAD_FOR = 15 * MINUTE;
/** At most one email per conversation per person in this window. */
const EMAIL_GAP = 60 * MINUTE;
/** Older conversations aren't emailed about at all. */
const LOOKBACK = 7 * 24 * 60 * MINUTE;

/**
 * Emails people about messages they haven't read after 15 minutes: one email per
 * conversation, at most once an hour, never with the message text. Called every
 * 15 minutes by the scheduled-jobs GitHub workflow.
 */
export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || request.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  }

  const now = Date.now();
  const candidates = await prisma.conversationParticipant.findMany({
    where: {
      conversation: { lastMessageAt: { gte: new Date(now - LOOKBACK), lte: new Date(now - UNREAD_FOR) } },
      OR: [{ lastEmailedAt: null }, { lastEmailedAt: { lt: new Date(now - EMAIL_GAP) } }],
      user: { deletedAt: null },
    },
    select: {
      id: true, conversationId: true, userId: true, lastReadAt: true, lastEmailedAt: true,
      user: { select: { email: true, name: true, role: true, notificationPreference: { select: { bookingUpdates: true } } } },
    },
    take: 500,
  });

  let sent = 0;
  for (const p of candidates) {
    if (!p.user.email || p.user.notificationPreference?.bookingUpdates === false) continue;
    // Only messages they haven't read and haven't already been emailed about.
    const since = [p.lastReadAt, p.lastEmailedAt].filter((d): d is Date => Boolean(d)).sort((a, b) => b.getTime() - a.getTime())[0];
    const unread = await prisma.message.findMany({
      where: {
        conversationId: p.conversationId,
        senderId: { not: p.userId },
        createdAt: { lte: new Date(now - UNREAD_FOR), ...(since ? { gt: since } : {}) },
      },
      select: { sender: { select: { name: true, musicianProfile: { select: { stageName: true } }, venueProfile: { select: { venueName: true } } } } },
      orderBy: { createdAt: "desc" },
    });
    if (unread.length === 0) continue;

    const s = unread[0].sender;
    const fromName = s.musicianProfile?.stageName ?? s.venueProfile?.venueName ?? s.name ?? "Someone";
    // Claim the slot first, so an overlapping run can't email twice.
    const claimed = await prisma.conversationParticipant.updateMany({
      where: { id: p.id, lastEmailedAt: p.lastEmailedAt },
      data: { lastEmailedAt: new Date(now) },
    });
    if (claimed.count === 0) continue;
    try {
      await sendUnreadMessagesEmail(
        { email: p.user.email, name: p.user.name ?? undefined },
        { fromName, count: unread.length, recipientRole: p.user.role === "musician" ? "creator" : "client" },
      );
      sent += 1;
    } catch (err) {
      log.error({ err, participantId: p.id }, "Failed to send unread-message email");
    }
  }

  return NextResponse.json({ success: true, data: { checked: candidates.length, sent } });
}
