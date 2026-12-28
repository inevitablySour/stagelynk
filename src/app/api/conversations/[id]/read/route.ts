import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { sameOrigin } from "@/lib/message-safety";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return NextResponse.json({ success: false, message: "Forbidden" }, { status: 403 });
  const session = await auth();
  if (!session?.user) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const updated = await prisma.conversationParticipant.updateMany({
    where: { conversationId: id, userId: session.user.id },
    data: { lastReadAt: new Date() },
  });
  if (updated.count === 0) return NextResponse.json({ success: false, message: "Conversation not found" }, { status: 404 });
  return NextResponse.json({ success: true });
}
