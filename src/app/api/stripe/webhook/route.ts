import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { stripe, fromMinorUnits } from "@/lib/stripe";
import { prisma } from "@/lib/db";
import { getLogger } from "@/lib/logger";
import { writeAuditLog } from "@/lib/audit-log";
import { confirmOpenCallPayment } from "@/lib/open-call-payments";
import { confirmBankPayment } from "@/lib/bank-payments";
import { handleChargeRefunded, handleChargebackCreated, handleChargebackClosed } from "@/lib/stripe-events";

const log = getLogger("stripe-webhook");

export async function POST(request: Request) {
  const signature = request.headers.get("stripe-signature");
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!signature || !webhookSecret) {
    return NextResponse.json({ error: "Webhook not configured" }, { status: 400 });
  }

  const rawBody = await request.text();

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch (error) {
    log.warn({ err: error }, "Stripe webhook signature verification failed");
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  try {
    switch (event.type) {
      case "payment_intent.succeeded": {
        const paymentIntent = event.data.object as Stripe.PaymentIntent;
        await handlePaymentIntentSucceeded(paymentIntent);
        break;
      }

      case "payment_intent.payment_failed": {
        const paymentIntent = event.data.object as Stripe.PaymentIntent;
        await handlePaymentIntentFailed(paymentIntent);
        break;
      }

      case "charge.refunded": {
        const charge = event.data.object as Stripe.Charge;
        await handleChargeRefunded(charge);
        break;
      }

      case "charge.dispute.created": {
        const dispute = event.data.object as Stripe.Dispute;
        await handleChargebackCreated(dispute);
        break;
      }

      case "charge.dispute.closed": {
        const dispute = event.data.object as Stripe.Dispute;
        await handleChargebackClosed(dispute);
        break;
      }

      default:
        break;
    }
  } catch (error) {
    log.error({ err: error, eventType: event.type }, "Error handling Stripe webhook event");
    return NextResponse.json({ error: "Webhook handler failed" }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}

async function handlePaymentIntentSucceeded(paymentIntent: Stripe.PaymentIntent) {
  const bookingId = paymentIntent.metadata?.bookingId;
  if (!bookingId) return;
  if (paymentIntent.metadata.source === "open_call") {
    await confirmOpenCallPayment(bookingId, paymentIntent);
    return;
  }
  if (paymentIntent.metadata.kind === "booking_bank") {
    await confirmBankPayment(paymentIntent);
    return;
  }

  const booking = await prisma.booking.findUnique({ where: { id: bookingId } });
  if (!booking) return;

  await prisma.$transaction(async (tx) => {
    await tx.booking.updateMany({
      where: { id: bookingId, stripePaymentIntentId: paymentIntent.id },
      data: { paymentStatus: "paid" },
    });

    await tx.marketplaceTransaction.updateMany({
      where: { bookingId, providerPaymentId: paymentIntent.id },
      data: { status: "paid", paidAt: new Date() },
    });
  });

  await writeAuditLog({
    event: "payment_succeeded",
    category: "payment",
    level: "info",
    targetType: "Booking",
    targetId: bookingId,
    metadata: { paymentIntentId: paymentIntent.id, amount: fromMinorUnits(paymentIntent.amount) },
  });
}

async function handlePaymentIntentFailed(paymentIntent: Stripe.PaymentIntent) {
  const bookingId = paymentIntent.metadata?.bookingId;
  if (!bookingId) return;
  if (paymentIntent.metadata.source === "open_call") return;
  if (paymentIntent.metadata.kind === "booking_bank") {
    // A failed or abandoned bank payment can simply be tried again until the deadline, so the booking stays payable.
    await writeAuditLog({ event: "bank_payment_failed", category: "payment", level: "warn", targetType: "Booking", targetId: bookingId, metadata: { paymentIntentId: paymentIntent.id, reason: paymentIntent.last_payment_error?.code } });
    return;
  }

  await prisma.$transaction(async (tx) => {
    await tx.booking.update({
      where: { id: bookingId },
      data: { paymentStatus: "failed" },
    });

    await tx.marketplaceTransaction.updateMany({
      where: { bookingId, providerPaymentId: paymentIntent.id },
      data: { status: "failed" },
    });
  });

  await writeAuditLog({
    event: "payment_failed",
    category: "payment",
    level: "warn",
    targetType: "Booking",
    targetId: bookingId,
    metadata: { paymentIntentId: paymentIntent.id },
  });
}
