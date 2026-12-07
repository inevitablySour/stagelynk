import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getLogger } from "@/lib/logger";
import { bankPaymentsEnabled, canPayByBank, createBankPaymentIntent, enabledBankMethods } from "@/lib/bank-payments";

const log = getLogger("api-booking-pay-by-bank");

/**
 * Starts (or resumes) the bank payment (iDEAL / Bancontact) for an accepted
 * booking. Returns the client secret the browser uses to send the client to
 * their bank. The booking only becomes paid when Stripe confirms the payment
 * by webhook, never because the browser says so.
 */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user || session.user.role !== "venue") {
    return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  }
  if (!bankPaymentsEnabled()) {
    return NextResponse.json({ success: false, message: "Paying by bank isn't available yet." }, { status: 503 });
  }

  const venue = await prisma.venueProfile.findUnique({ where: { userId: session.user.id }, select: { id: true } });
  const booking = venue ? await prisma.booking.findFirst({ where: { id, venueId: venue.id } }) : null;
  if (!booking) return NextResponse.json({ success: false, message: "Booking not found" }, { status: 404 });

  if (!canPayByBank(booking)) {
    const message = booking.paymentStatus === "paid" ? "This booking is already paid."
      : booking.paymentMethodKind !== "bank" ? "This booking is not set up to be paid by bank."
      : booking.paymentDueAt && booking.paymentDueAt <= new Date() ? "The payment window for this booking has closed."
      : "This booking isn't waiting for payment.";
    return NextResponse.json({ success: false, message }, { status: 409 });
  }

  try {
    const { paymentIntent } = await createBankPaymentIntent({
      bookingId: booking.id,
      userId: session.user.id,
      amount: booking.totalChargeAmount,
      currency: booking.currency,
      existingPaymentIntentId: booking.stripePaymentIntentId,
    });
    if (booking.stripePaymentIntentId !== paymentIntent.id) {
      await prisma.booking.update({ where: { id: booking.id }, data: { stripePaymentIntentId: paymentIntent.id, paymentStatus: "pending" } });
    }
    return NextResponse.json({
      success: true,
      clientSecret: paymentIntent.client_secret,
      paymentIntentId: paymentIntent.id,
      methods: enabledBankMethods(),
      amount: booking.totalChargeAmount,
      currency: booking.currency,
      payBy: booking.paymentDueAt,
    });
  } catch (error) {
    log.error({ err: error, bookingId: booking.id }, "Couldn't start the bank payment");
    return NextResponse.json({ success: false, message: "We couldn't start the bank payment. Please try again, or contact support if it keeps happening." }, { status: 502 });
  }
}
