import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { ensureBookingConversation } from "@/lib/conversations";
import { sameOrigin } from "@/lib/message-safety";

/**
 * Opens (or returns) the message thread for a booking. Only the booking's client and
 * creative can; a thread exists only once there's a booking, never from a profile.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return NextResponse.json({ success: false, message: "Forbidden" }, { status: 403 });
  const session = await auth();
  if (!session?.user) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const booking = await prisma.booking.findUnique({
    where: { id },
    select: { musician: { select: { userId: true } }, venue: { select: { userId: true } } },
  });
  if (!booking || (booking.musician.userId !== session.user.id && booking.venue.userId !== session.user.id)) {
    return NextResponse.json({ success: false, message: "Booking not found" }, { status: 404 });
  }

  const conversationId = await ensureBookingConversation(id);
  if (!conversationId) return NextResponse.json({ success: false, message: "Booking not found" }, { status: 404 });
  return NextResponse.json({ success: true, data: { conversationId } });
}
