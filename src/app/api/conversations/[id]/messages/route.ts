import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { broadcastMessage } from "@/lib/supabase-admin";
import { getMembership, hidesContacts, presentMessage } from "@/lib/conversations";
import { encryptMessage } from "@/lib/message-crypto";
import { MAX_MESSAGE_LENGTH, checkSendRate, cleanMessage, sameOrigin } from "@/lib/message-safety";
import { getLogger } from "@/lib/logger";

const log = getLogger("api-conversation-messages");

const bodySchema = z.object({ body: z.string().max(MAX_MESSAGE_LENGTH * 2).transform(cleanMessage).pipe(z.string().min(1).max(MAX_MESSAGE_LENGTH)) });

const notFound = () => NextResponse.json({ success: false, message: "Conversation not found" }, { status: 404 });

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const membership = await getMembership(id, session.user.id);
  if (!membership) return notFound();

  const after = request.nextUrl.searchParams.get("after");
  const afterDate = after ? new Date(after) : null;
  const messages = await prisma.message.findMany({
    where: { conversationId: id, ...(afterDate && !Number.isNaN(afterDate.getTime()) ? { createdAt: { gt: afterDate } } : {}) },
    orderBy: { createdAt: "asc" },
    take: 200,
  });

  const hide = hidesContacts(membership.conversation);
  return NextResponse.json({ success: true, data: messages.map((m) => presentMessage(m, hide)), contactsHidden: hide });
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return NextResponse.json({ success: false, message: "Forbidden" }, { status: 403 });
  const session = await auth();
  if (!session?.user) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const membership = await getMembership(id, session.user.id);
  if (!membership) return notFound();

  const limited = await checkSendRate(session.user.id);
  if (limited) return NextResponse.json({ success: false, message: limited }, { status: 429 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ success: false, message: "Write a message first (up to 4,000 characters)." }, { status: 400 });

  const now = new Date();
  const message = await prisma.$transaction(async (tx) => {
    const created = await tx.message.create({ data: { conversationId: id, senderId: session.user.id, body: encryptMessage(parsed.data.body, id) } });
    await tx.conversation.update({ where: { id }, data: { lastMessageAt: created.createdAt } });
    // Sending counts as reading everything up to now.
    await tx.conversationParticipant.update({ where: { id: membership.id }, data: { lastReadAt: now } });
    return created;
  });

  // The realtime channel isn't access-controlled, so it carries only a "new message" signal.
  // Members fetch the message itself through this authenticated route.
  broadcastMessage(id, { conversationId: id, messageId: message.id }).catch((err) => log.error({ err }, "Failed to broadcast message signal"));

  return NextResponse.json({ success: true, data: presentMessage(message, hidesContacts(membership.conversation)) }, { status: 201 });
}
