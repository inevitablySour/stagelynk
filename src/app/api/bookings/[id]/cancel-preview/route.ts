import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { loadBookingForSettlement, previewCancellationFor } from "@/lib/booking-settlement";
import { isTimedProject } from "@/lib/cancellation-policy";
import { combineEventDateAndStartTime } from "@/lib/event-datetime";

/** Tells the person about to cancel exactly what will happen to the money, without changing anything. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

  const booking = await loadBookingForSettlement(id);
  if (!booking) return NextResponse.json({ success: false, message: "Booking not found" }, { status: 404 });

  let by: "musician" | "venue" | null = null;
  if (session.user.role === "musician") {
    const musician = await prisma.musicianProfile.findUnique({ where: { userId: session.user.id } });
    if (musician?.id === booking.musicianId) by = "musician";
  } else if (session.user.role === "venue") {
    const venue = await prisma.venueProfile.findUnique({ where: { userId: session.user.id } });
    if (venue?.id === booking.venueId) by = "venue";
  }
  if (!by) return NextResponse.json({ success: false, message: "Booking not found" }, { status: 404 });

  const preview = previewCancellationFor(booking, by);
  let blocked: string | null = null;
  if (booking.status !== "pending" && booking.status !== "accepted") blocked = "This booking can no longer be cancelled.";
  else if (booking.cancellationSettledAt) blocked = "This booking has already been cancelled.";
  else if (booking.disputes.some((d) => !d.status.startsWith("resolved"))) blocked = "This booking has an open dispute. It has to be resolved first.";
  else if (by === "venue" && isTimedProject(booking) && booking.deliveredAt) blocked = "The creative has delivered this work. Approve it, or use \"Report a problem\" if something is wrong.";
  else if (!preview.unpaid && booking.paymentStructure !== "milestone" && new Date() >= combineEventDateAndStartTime(booking.eventDate, booking.startTime)) blocked = "This booking has already started. Use \"Report a problem\" instead.";
  else if (booking.paymentStructure === "milestone" && booking.milestones.some((m) => m.status === "submitted" || m.status === "approved")) blocked = "There is submitted work waiting for review. Approve it or report a problem before cancelling.";

  return NextResponse.json({ success: true, data: { ...preview, currency: booking.currency, by, blocked, project: isTimedProject(booking) } });
}
