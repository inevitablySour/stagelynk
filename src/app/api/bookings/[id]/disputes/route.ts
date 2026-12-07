import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getRequestMetadata } from "@/lib/request-context";
import { DisputeError, fileBookingDispute } from "@/lib/booking-disputes";


const fileDisputeSchema = z.object({
  kind: z.enum(["cancellation", "refund_request"]),
  timing: z.enum(["pre_event", "post_event"]),
  reason: z.string().trim().min(10, "Describe the issue in at least 10 characters").max(3000),
  requestedRefundAmount: z.number().min(0).optional(),
});

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  }

  const parsed = fileDisputeSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ success: false, message: "Invalid dispute", errors: parsed.error.flatten() }, { status: 400 });
  }

  const booking = await prisma.booking.findUnique({
    where: { id },
    include: {
      musician: { select: { stageName: true, user: { select: { email: true } } } },
      venue: { select: { venueName: true, user: { select: { email: true } } } },
    },
  });
  if (!booking) {
    return NextResponse.json({ success: false, message: "Booking not found" }, { status: 404 });
  }

  let initiatedBy: "musician" | "venue" | null = null;
  if (session.user.role === "musician") {
    const musician = await prisma.musicianProfile.findUnique({ where: { userId: session.user.id } });
    if (musician?.id === booking.musicianId) initiatedBy = "musician";
  } else if (session.user.role === "venue") {
    const venue = await prisma.venueProfile.findUnique({ where: { userId: session.user.id } });
    if (venue?.id === booking.venueId) initiatedBy = "venue";
  }
  if (!initiatedBy) {
    return NextResponse.json({ success: false, message: "Booking not found" }, { status: 404 });
  }

  const { kind, timing, reason, requestedRefundAmount } = parsed.data;
  const requestMetadata = await getRequestMetadata();
  let dispute;
  try {
    dispute = await fileBookingDispute({ bookingId: id, initiatedBy, userId: session.user.id, userEmail: session.user.email, kind, timing, reason, requestedRefundAmount, request: requestMetadata });
  } catch (error) {
    if (error instanceof DisputeError) return NextResponse.json({ success: false, message: error.message }, { status: error.status });
    throw error;
  }

  return NextResponse.json({ success: true, data: dispute });
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  }

  const booking = await prisma.booking.findUnique({ where: { id } });
  if (!booking) {
    return NextResponse.json({ success: false, message: "Booking not found" }, { status: 404 });
  }

  let isParty = session.user.role === "admin";
  if (session.user.role === "musician") {
    const musician = await prisma.musicianProfile.findUnique({ where: { userId: session.user.id } });
    isParty = musician?.id === booking.musicianId;
  } else if (session.user.role === "venue") {
    const venue = await prisma.venueProfile.findUnique({ where: { userId: session.user.id } });
    isParty = venue?.id === booking.venueId;
  }
  if (!isParty) {
    return NextResponse.json({ success: false, message: "Booking not found" }, { status: 404 });
  }

  const disputes = await prisma.bookingDispute.findMany({ where: { bookingId: id }, orderBy: { createdAt: "desc" } });
  return NextResponse.json({ success: true, data: disputes });
}
