import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/db";
import { decryptMessage } from "@/lib/message-crypto";

/**
 * Shared messaging rules for every conversation kind: creative↔creative matches and
 * open calls, and client↔creative booking threads. Members are accounts (User ids).
 *
 * Booking threads open once a booking exists, and email addresses and phone numbers
 * are hidden until that booking is paid, so the deal and its payment stay protected
 * on the platform. Messages are stored as written; masking happens when they're read,
 * so they show in full once the booking is paid (and to admins handling a dispute).
 */

type Tx = Prisma.TransactionClient | PrismaClient;

export const CONTACT_HIDDEN = "[contact details hidden until the booking is paid]";

const EMAIL = /[A-Z0-9._%+-]+\s*(?:@|\(at\)|\[at\])\s*[A-Z0-9-]+(?:\s*(?:\.|\(dot\)|\[dot\])\s*[A-Z0-9-]+)+/gi;
// A run of 8+ digits, allowing the spaces, dots, dashes and brackets phone numbers are written with.
const PHONE = /(?:\+|00)?\d(?:[\s().-]*\d){7,}/g;

/** Hides email addresses and phone numbers. Returns the text and whether anything was hidden. */
export function maskContacts(body: string): { body: string; masked: boolean } {
  let masked = false;
  const out = body
    .replace(EMAIL, () => { masked = true; return CONTACT_HIDDEN; })
    .replace(PHONE, (match) => {
      // Dates and times like 2026-12-15 or 20:00-22:00 have fewer than 8 digits in a row; prices rarely reach 8.
      if (match.replace(/\D/g, "").length < 8) return match;
      masked = true;
      return CONTACT_HIDDEN;
    });
  return { body: out, masked };
}

/** A booking counts as paid in these states. Contact details and private files unlock then. */
export const PAID_PAYMENT_STATUSES = ["paid", "partially_refunded"] as const;
const PAID = new Set<string>(PAID_PAYMENT_STATUSES);

/** Contact details stay hidden in a booking thread until its booking has been paid. */
export function hidesContacts(conversation: { kind: string; booking?: { paymentStatus: string } | null }): boolean {
  return conversation.kind === "booking" && !PAID.has(conversation.booking?.paymentStatus ?? "pending");
}

/** Decrypts a stored message and, in an unpaid booking thread, hides contact details. */
export function presentMessage<M extends { body: string; conversationId: string }>(message: M, hide: boolean): M & { masked: boolean } {
  const plain = decryptMessage(message.body, message.conversationId);
  if (!hide) return { ...message, body: plain, masked: false };
  const { body, masked } = maskContacts(plain);
  return { ...message, body, masked };
}

/** The caller's membership, with what's needed to decide masking. Null when not a member. */
export async function getMembership(conversationId: string, userId: string) {
  const participant = await prisma.conversationParticipant.findUnique({
    where: { conversationId_userId: { conversationId, userId } },
    include: { conversation: { select: { id: true, kind: true, bookingId: true, booking: { select: { paymentStatus: true } } } } },
  });
  return participant;
}

/** The booking's thread, created on first use with the client and the creative as members. */
export async function ensureBookingConversation(bookingId: string, db: Tx = prisma): Promise<string | null> {
  const existing = await db.conversation.findUnique({ where: { bookingId }, select: { id: true } });
  if (existing) return existing.id;
  const booking = await db.booking.findUnique({
    where: { id: bookingId },
    select: { musician: { select: { userId: true } }, venue: { select: { userId: true } } },
  });
  if (!booking) return null;
  try {
    const created = await db.conversation.create({
      data: {
        kind: "booking",
        bookingId,
        participants: { create: [{ userId: booking.venue.userId }, { userId: booking.musician.userId }] },
      },
      select: { id: true },
    });
    return created.id;
  } catch (err) {
    // Two requests raced to open the same thread; the other one won.
    if ((err as { code?: string }).code === "P2002") {
      return (await db.conversation.findUnique({ where: { bookingId }, select: { id: true } }))?.id ?? null;
    }
    throw err;
  }
}

export interface ConversationSummary {
  id: string;
  kind: "p2p_match" | "open_call" | "booking";
  other: { userId: string; name: string; image: string | null; role: "client" | "creative"; musicianId: string | null };
  booking: { id: string; title: string; eventDate: string; status: string; paymentStatus: string; payoutStatus: string; payoutReleaseAt: string | null } | null;
  lastMessage: { body: string; createdAt: string; fromMe: boolean } | null;
  lastMessageAt: string | null;
  unreadCount: number;
}

/** Everything in the caller's inbox, newest first. */
export async function listConversations(userId: string): Promise<ConversationSummary[]> {
  const rows = await prisma.conversationParticipant.findMany({
    where: { userId },
    include: {
      conversation: {
        include: {
          participants: {
            where: { userId: { not: userId } },
            include: {
              user: {
                select: {
                  id: true, name: true, image: true,
                  musicianProfile: { select: { id: true, stageName: true, profileImage: true } },
                  venueProfile: { select: { venueName: true, profileImage: true } },
                },
              },
            },
          },
          booking: { select: { id: true, title: true, eventDate: true, status: true, paymentStatus: true, payoutStatus: true, payoutReleaseAt: true } },
          messages: { orderBy: { createdAt: "desc" }, take: 1 },
        },
      },
    },
    orderBy: [{ conversation: { lastMessageAt: { sort: "desc", nulls: "last" } } }, { createdAt: "desc" }],
  });

  return Promise.all(
    rows.map(async (row) => {
      const c = row.conversation;
      const unreadCount = await prisma.message.count({
        where: { conversationId: c.id, senderId: { not: userId }, ...(row.lastReadAt ? { createdAt: { gt: row.lastReadAt } } : {}) },
      });
      const u = c.participants[0]?.user;
      const isCreative = Boolean(u?.musicianProfile);
      const last = c.messages[0] ?? null;
      return {
        id: c.id,
        kind: c.kind,
        other: {
          userId: u?.id ?? "",
          name: (isCreative ? u?.musicianProfile?.stageName : u?.venueProfile?.venueName) ?? u?.name ?? "Deleted account",
          image: (isCreative ? u?.musicianProfile?.profileImage : u?.venueProfile?.profileImage) ?? u?.image ?? null,
          role: isCreative ? "creative" : "client",
          musicianId: u?.musicianProfile?.id ?? null,
        },
        booking: c.booking
          ? {
              id: c.booking.id, title: c.booking.title, eventDate: c.booking.eventDate.toISOString(), status: c.booking.status,
              paymentStatus: c.booking.paymentStatus, payoutStatus: c.booking.payoutStatus, payoutReleaseAt: c.booking.payoutReleaseAt?.toISOString() ?? null,
            }
          : null,
        lastMessage: last
          ? { body: presentMessage(last, hidesContacts(c)).body, createdAt: last.createdAt.toISOString(), fromMe: last.senderId === userId }
          : null,
        lastMessageAt: c.lastMessageAt?.toISOString() ?? null,
        unreadCount,
      } satisfies ConversationSummary;
    })
  );
}

/** Total unread messages across the caller's conversations, for the menu badge. */
export async function unreadTotal(userId: string): Promise<number> {
  const rows = await prisma.conversationParticipant.findMany({ where: { userId }, select: { conversationId: true, lastReadAt: true } });
  if (rows.length === 0) return 0;
  return prisma.message.count({
    where: {
      senderId: { not: userId },
      OR: rows.map((r) => ({ conversationId: r.conversationId, ...(r.lastReadAt ? { createdAt: { gt: r.lastReadAt } } : {}) })),
    },
  });
}
