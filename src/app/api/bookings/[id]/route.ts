import { NextResponse } from "next/server";
import { z } from "zod/v4";
import type Stripe from "stripe";
import type { Session } from "next-auth";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getLogger } from "@/lib/logger";
import { writeAuditLog } from "@/lib/audit-log";
import { getRequestMetadata } from "@/lib/request-context";
import { releaseHold, captureHold } from "@/lib/booking-escrow";
import { stripe, toMinorUnits } from "@/lib/stripe";
import { combineEventDateAndEndTime, combineEventDateAndStartTime } from "@/lib/event-datetime";
import { planPayment, balanceDueAt } from "@/lib/payment-structures";
import { cancelBooking, SettlementError } from "@/lib/booking-settlement";
import { isTimedProject } from "@/lib/cancellation-policy";
import { startWork, deliverWork, approveDelivery, DeliveryError } from "@/lib/project-delivery";
import { fileBookingDispute, DisputeError } from "@/lib/booking-disputes";
import { AccountPausedError, assertNotPaused } from "@/lib/strikes";
import { decideExtension, LatenessError, requestExtension, waiveLateFee } from "@/lib/lateness";
import { bankPaymentDeadline, bankPaymentsEnabled } from "@/lib/bank-payments";
import { payoutScheduleOnCompletion } from "@/lib/trust-data";
import {
  sendBookingAcceptedEmail,
  sendBookingDeclinedEmail,
  sendPaymentFailedEmail,
} from "@/lib/email-templates";

const log = getLogger("api-bookings-patch");
const NEGOTIATION_RESPONSE_WINDOW_MS = 48 * 60 * 60 * 1000;

const updateBookingSchema = z.object({
  action: z.enum(["accept", "decline", "cancel", "complete", "counter", "accept-counter", "decline-counter", "start-work", "deliver", "approve-delivery", "request-extension", "decide-extension", "waive"]),
  // Why a creative is cancelling a paid booking. "client_issue" holds the payment and opens a dispute instead of cancelling.
  cancelReason: z.enum(["unavailable", "client_issue"]).optional(),
  cancelNote: z.string().trim().max(3000).optional(),
  // More time on a project: the creative's request, the client's answer, and a waived late fee.
  newDate: z.iso.datetime({ offset: true }).or(z.iso.date()).optional(),
  reason: z.string().trim().min(5, "Say why you need more time").max(1000).optional(),
  extensionId: z.string().optional(),
  decision: z.enum(["accept", "decline"]).optional(),
  waiveFee: z.boolean().optional(),
  stage: z.union([z.literal(1), z.literal(2)]).optional(),
  deliveryNote: z.string().trim().min(5, "Say where the work can be found (at least 5 characters)").max(2000).optional(),
  counterFee: z.number().min(0).optional(),
  // Second step of re-authorising a higher agreed price.
  paymentIntentId: z.string().optional(),
});

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  }

  const parsed = updateBookingSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ success: false, message: "Invalid booking update", errors: parsed.error.flatten() }, { status: 400 });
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

  let isOwner = false;
  if (session.user.role === "musician") {
    const musician = await prisma.musicianProfile.findUnique({ where: { userId: session.user.id } });
    isOwner = musician?.id === booking.musicianId;
  } else if (session.user.role === "venue") {
    const venue = await prisma.venueProfile.findUnique({ where: { userId: session.user.id } });
    isOwner = venue?.id === booking.venueId;
  }

  if (!isOwner) {
    return NextResponse.json({ success: false, message: "Booking not found" }, { status: 404 });
  }

  const { action } = parsed.data;
  const isMusician = session.user.role === "musician";

  if (action === "start-work" || action === "deliver" || action === "approve-delivery") {
    if (action === "approve-delivery" ? isMusician : !isMusician) {
      return NextResponse.json({ success: false, message: action === "approve-delivery" ? "Only the client can approve delivered work." : "Only the creative can do this." }, { status: 403 });
    }
    if (action === "deliver" && !parsed.data.deliveryNote) {
      return NextResponse.json({ success: false, message: "Say where the work can be found (at least 5 characters)." }, { status: 400 });
    }
    try {
      const updated = action === "start-work" ? await startWork(id, session.user.id)
        : action === "deliver" ? await deliverWork(id, session.user.id, parsed.data.deliveryNote!)
        : await approveDelivery(id, "client", session.user.id);
      return NextResponse.json({ success: true, data: updated });
    } catch (error) {
      if (error instanceof DeliveryError) return NextResponse.json({ success: false, message: error.message }, { status: error.status });
      log.error({ err: error, bookingId: id }, "Project delivery action failed");
      return NextResponse.json({ success: false, message: "That didn't go through. Please try again." }, { status: 500 });
    }
  }

  if (action === "request-extension" || action === "decide-extension" || action === "waive") {
    const creativeOnly = action === "request-extension";
    if (creativeOnly ? !isMusician : isMusician) {
      return NextResponse.json({ success: false, message: creativeOnly ? "Only the creative can ask for more time." : "Only the client can do this." }, { status: 403 });
    }
    try {
      if (action === "request-extension") {
        if (!parsed.data.newDate || !parsed.data.reason) return NextResponse.json({ success: false, message: "Give a new date and a reason." }, { status: 400 });
        await requestExtension({ bookingId: id, newDate: new Date(parsed.data.newDate), reason: parsed.data.reason });
      } else if (action === "decide-extension") {
        if (!parsed.data.extensionId || !parsed.data.decision) return NextResponse.json({ success: false, message: "Choose accept or decline." }, { status: 400 });
        await decideExtension({ extensionId: parsed.data.extensionId, clientUserId: session.user.id, decision: parsed.data.decision, waiveFee: parsed.data.waiveFee });
      } else {
        if (!parsed.data.stage) return NextResponse.json({ success: false, message: "Choose which late fee to waive." }, { status: 400 });
        await waiveLateFee({ bookingId: id, stage: parsed.data.stage, clientUserId: session.user.id });
      }
      return NextResponse.json({ success: true });
    } catch (error) {
      if (error instanceof LatenessError) return NextResponse.json({ success: false, message: error.message }, { status: error.status });
      log.error({ err: error, bookingId: id }, "Extension action failed");
      return NextResponse.json({ success: false, message: "That didn't go through. Please try again." }, { status: 500 });
    }
  }

  if (action === "complete" && isTimedProject(booking)) {
    return NextResponse.json({ success: false, message: "Projects are finished by delivering the work. Use \"Deliver work\" and the client approves it." }, { status: 400 });
  }
  const isNegotiated = booking.source === "direct_request";
  if (booking.source === "job_application") {
    const paidAndAccepted = booking.status === "accepted" && (booking.paymentStatus === "paid" || booking.paymentStructure === "milestone");
    if (!((action === "complete" || action === "cancel") && paidAndAccepted)) {
      return NextResponse.json({ success: false, message: "Open-call payment decisions must be managed from the open-call applicant screen." }, { status: 409 });
    }
    if (action === "cancel") return handleCancel(booking, isMusician, session, id, parsed.data.cancelReason, parsed.data.cancelNote);
    const application = booking.jobApplicationId ? await prisma.jobApplication.findUnique({ where: { id: booking.jobApplicationId }, include: { jobListing: true } }) : null;
    if (!application?.jobListing.eventEndsAt || application.jobListing.eventEndsAt > new Date()) {
      return NextResponse.json({ success: false, message: "The event must end before it can be marked complete." }, { status: 400 });
    }
  }

  if (action === "complete" && booking.paymentStructure === "deposit_balance" && !booking.balanceChargedAt) {
    return NextResponse.json({ success: false, message: "The balance payment hasn't gone through yet, so this booking can't be completed." }, { status: 409 });
  }

  if (action === "complete" && booking.paymentMethodKind === "bank" && booking.paymentStatus !== "paid") {
    return NextResponse.json({ success: false, message: "The client hasn't paid for this booking yet, so it can't be completed." }, { status: 409 });
  }

  if (action === "cancel") return handleCancel(booking, isMusician, session, id, parsed.data.cancelReason, parsed.data.cancelNote);

  if (isNegotiated) {
    return handleNegotiatedAction({ booking, action, counterFee: parsed.data.counterFee, paymentIntentId: parsed.data.paymentIntentId, isMusician, session, requestId: id });
  }

  return handleSimpleAction({ booking, action, isMusician, session, requestId: id });
}

/** Cancels by the cancellation policy: refunds the client by the tiers, keeps the creator's earned share, pays it out after the hold. */
async function handleCancel(booking: { id: string; eventDate: Date; startTime: string }, isMusician: boolean, session: Session, id: string, cancelReason?: "unavailable" | "client_issue", cancelNote?: string) {
  // A creative cancelling a paid booking says why. If the problem is the client, the payment is held and an administrator reviews it, instead of the client being refunded automatically.
  if (isMusician && (await prisma.marketplaceTransaction.count({ where: { bookingId: id, status: { in: ["paid", "partially_refunded"] } } })) > 0) {
    if (!cancelReason) return NextResponse.json({ success: false, message: "Choose why you're cancelling." }, { status: 400 });
    if (cancelReason === "client_issue") {
      if (!cancelNote || cancelNote.length < 10) return NextResponse.json({ success: false, message: "Describe the problem with the client (at least 10 characters) so it can be reviewed." }, { status: 400 });
      try {
        const dispute = await fileBookingDispute({
          bookingId: id, initiatedBy: "musician", userId: session.user.id, userEmail: session.user.email, kind: "cancellation",
          timing: new Date() < combineEventDateAndStartTime(booking.eventDate, booking.startTime) ? "pre_event" : "post_event",
          reason: cancelNote, request: await getRequestMetadata(),
        });
        const updated = await prisma.booking.findUniqueOrThrow({ where: { id } });
        return NextResponse.json({ success: true, data: updated, disputeOpened: true, dispute });
      } catch (error) {
        if (error instanceof DisputeError) return NextResponse.json({ success: false, message: error.message }, { status: error.status });
        throw error;
      }
    }
  }
  try {
    const result = await cancelBooking({ bookingId: id, by: isMusician ? "musician" : "venue", actorUserId: session.user.id });
    const updated = await prisma.booking.findUniqueOrThrow({ where: { id } });
    return NextResponse.json({ success: true, data: updated, settlement: result });
  } catch (error) {
    if (error instanceof SettlementError) {
      return NextResponse.json({ success: false, message: error.message }, { status: error.status });
    }
    log.error({ err: error, bookingId: booking.id }, "Cancellation failed");
    return NextResponse.json({ success: false, message: "We couldn't complete the cancellation. Nothing has been changed; please try again." }, { status: 500 });
  }
}

// Job-application-sourced bookings have no hold/negotiation - unchanged
// simple status transitions (payment already settled when the application
// was accepted).
async function handleSimpleAction({
  booking,
  action,
  isMusician,
  session,
  requestId: id,
}: {
  booking: NonNullable<Awaited<ReturnType<typeof prisma.booking.findUnique>>> & {
    musician: { stageName: string; user: { email: string | null } };
    venue: { venueName: string; user: { email: string | null } };
  };
  action: string;
  isMusician: boolean;
  session: Session;
  requestId: string;
}) {
  const transitions: Record<string, { allowed: boolean; status: "accepted" | "declined" | "cancelled" | "completed" }> = {
    accept: { allowed: isMusician && booking.status === "pending", status: "accepted" },
    decline: { allowed: isMusician && booking.status === "pending", status: "declined" },
    cancel: { allowed: booking.status === "pending" || booking.status === "accepted", status: "cancelled" },
    complete: { allowed: isMusician && booking.status === "accepted", status: "completed" },
  };

  const transition = transitions[action];
  if (!transition?.allowed) {
    return NextResponse.json({ success: false, message: "This action is not allowed for the booking's current state" }, { status: 400 });
  }

  const schedule = action === "complete" ? await payoutScheduleOnCompletion(booking) : {};
  const updated = await prisma.booking.update({ where: { id }, data: { status: transition.status, ...schedule } });

  const requestMetadata = await getRequestMetadata();
  await writeAuditLog({
    event: `booking_${action}`,
    category: "booking",
    level: "info",
    actorUserId: session.user.id,
    actorEmail: session.user.email ?? undefined,
    ipAddress: requestMetadata.ipAddress,
    userAgent: requestMetadata.userAgent,
    requestId: requestMetadata.requestId,
    targetType: "Booking",
    targetId: id,
  });

  return NextResponse.json({ success: true, data: updated });
}

async function handleNegotiatedAction({
  booking,
  action,
  counterFee,
  paymentIntentId,
  isMusician,
  session,
  requestId: id,
}: {
  booking: NonNullable<Awaited<ReturnType<typeof prisma.booking.findUnique>>> & {
    musician: { stageName: string; user: { email: string | null } };
    venue: { venueName: string; user: { email: string | null } };
  };
  action: string;
  counterFee?: number;
  paymentIntentId?: string;
  isMusician: boolean;
  session: Session;
  requestId: string;
}) {
  const requestMetadata = await getRequestMetadata();

  async function logAndRespond(status: typeof booking.status, extra: Record<string, unknown> = {}) {
    const updated = await prisma.booking.findUniqueOrThrow({ where: { id } });
    await writeAuditLog({
      event: `booking_${action}`,
      category: "booking",
      level: "info",
      actorUserId: session.user.id,
      actorEmail: session.user.email ?? undefined,
      ipAddress: requestMetadata.ipAddress,
      userAgent: requestMetadata.userAgent,
      requestId: requestMetadata.requestId,
      targetType: "Booking",
      targetId: id,
      metadata: extra,
    });
    return NextResponse.json({ success: true, data: updated });
  }

  if (action === "accept") {
    if (!isMusician || booking.negotiationStatus !== "pending_response") {
      return NextResponse.json({ success: false, message: "This booking is not awaiting your response." }, { status: 400 });
    }
    try { await assertNotPaused(booking.musicianId); } catch (error) {
      if (error instanceof AccountPausedError) return NextResponse.json({ success: false, message: error.message }, { status: 403 });
      throw error;
    }
    await prisma.booking.updateMany({ where: { id, creatorRespondedAt: null }, data: { creatorRespondedAt: new Date() } });
    return captureAndConfirm(booking, requestMetadata, session, id, "accept");
  }

  if (action === "decline") {
    if (!isMusician || booking.negotiationStatus !== "pending_response") {
      return NextResponse.json({ success: false, message: "This booking is not awaiting your response." }, { status: 400 });
    }
    if (booking.stripePaymentIntentId) await releaseHold(booking.stripePaymentIntentId);
    await prisma.booking.update({
      where: { id },
      data: { status: "declined", negotiationStatus: "none", paymentStatus: "cancelled", creatorRespondedAt: booking.creatorRespondedAt ?? new Date() },
    });
    if (booking.venue.user.email) {
      sendBookingDeclinedEmail(
        { email: booking.venue.user.email, name: booking.venue.venueName },
        { artistName: booking.musician.stageName, eventDate: booking.eventDate }
      ).catch((err) => log.error({ err }, "Failed to send booking declined email"));
    }
    return logAndRespond("declined");
  }

  if (action === "counter") {
    if (!isMusician || booking.negotiationStatus !== "pending_response") {
      return NextResponse.json({ success: false, message: "This booking is not awaiting your response." }, { status: 400 });
    }
    if (counterFee === undefined || counterFee <= 0) {
      return NextResponse.json({ success: false, message: "A counter-offer amount is required." }, { status: 400 });
    }
    await prisma.booking.update({
      where: { id },
      data: {
        negotiationStatus: "counter_pending",
        creatorRespondedAt: booking.creatorRespondedAt ?? new Date(),
        proposedFee: counterFee,
        proposedByUserId: session.user.id,
        responseDeadline: new Date(Date.now() + NEGOTIATION_RESPONSE_WINDOW_MS),
      },
    });
    return logAndRespond("pending", { counterFee });
  }

  if (action === "accept-counter") {
    if (isMusician || booking.negotiationStatus !== "counter_pending") {
      return NextResponse.json({ success: false, message: "There is no pending counter-offer to accept." }, { status: 400 });
    }
    return captureAndConfirm(booking, requestMetadata, session, id, "accept-counter", paymentIntentId);
  }

  if (action === "decline-counter") {
    if (isMusician || booking.negotiationStatus !== "counter_pending") {
      return NextResponse.json({ success: false, message: "There is no pending counter-offer to decline." }, { status: 400 });
    }
    // Revert to the original offer; the musician gets a fresh window to
    // accept/decline/counter it again. The original hold is untouched since
    // counters never altered it until accepted.
    await prisma.booking.update({
      where: { id },
      data: {
        negotiationStatus: "pending_response",
        proposedFee: booking.fee,
        proposedByUserId: null,
        responseDeadline: new Date(Date.now() + NEGOTIATION_RESPONSE_WINDOW_MS),
      },
    });
    return logAndRespond("pending");
  }

  if (action === "complete") {
    if (!isMusician || booking.status !== "accepted") {
      return NextResponse.json({ success: false, message: "This action is not allowed for the booking's current state" }, { status: 400 });
    }
    await prisma.booking.update({ where: { id }, data: { status: "completed", ...(await payoutScheduleOnCompletion(booking)) } });
    return logAndRespond("completed");
  }

  return NextResponse.json({ success: false, message: "Unsupported action" }, { status: 400 });
}

/** Shared by both a direct "accept" and a venue's "accept-counter": cancels any existing hold and places + captures a fresh one at the currently agreed fee, per policy that every agreed amount gets a brand new hold. */
async function captureAndConfirm(
  booking: NonNullable<Awaited<ReturnType<typeof prisma.booking.findUnique>>> & {
    musician: { stageName: string; user: { email: string | null } };
    venue: { venueName: string; user: { email: string | null } };
  },
  requestMetadata: Awaited<ReturnType<typeof getRequestMetadata>>,
  session: Session,
  id: string,
  action: string,
  newPaymentIntentId?: string
) {
  if (booking.paymentMethodKind === "bank") return acceptForBankPayment(booking, requestMetadata, session, id, action);

  if (!booking.stripeCustomerId || !booking.stripePaymentMethodId) {
    return NextResponse.json(
      { success: false, message: "This booking has no payment method on file and cannot be accepted." },
      { status: 400 }
    );
  }

  const agreedFee = booking.proposedFee ?? booking.fee;
  // A countered fee keeps the same deposit share as the original request.
  const depositPercent = booking.fee > 0 ? Math.round((booking.depositAmount / booking.fee) * 100) : undefined;
  // The rate was set when the request was made and stays the same, even if the fee is countered.
  const plan = planPayment({ structure: booking.paymentStructure, fee: agreedFee, currency: booking.currency, depositPercent, platformFeeRate: booking.platformFeeRate });

  const fees = plan.first!;
  const needed = toMinorUnits(fees.totalChargeAmount);
  let paymentIntent: Stripe.PaymentIntent;
  try {
    const existing = booking.stripePaymentIntentId ? await stripe.paymentIntents.retrieve(booking.stripePaymentIntentId) : null;
    if (existing && existing.status === "requires_capture" && needed <= existing.amount_capturable) {
      // Capture the agreed amount from the hold the client already authenticated with their bank.
      // A lower agreed price simply captures less and releases the rest.
      paymentIntent = await stripe.paymentIntents.capture(existing.id, { amount_to_capture: needed });
    } else {
      // The agreed price is higher than what the client authorised, or the hold has expired.
      // Only the client can authenticate a new one, so the artist can't accept it on their own.
      if (action !== "accept-counter") {
        return NextResponse.json({ success: false, message: "The client's payment authorisation has expired or no longer covers this booking. Ask them to send the request again." }, { status: 409 });
      }
      if (!newPaymentIntentId) {
        const hold = await stripe.paymentIntents.create({
          amount: needed,
          currency: booking.currency.toLowerCase(),
          customer: booking.stripeCustomerId,
          payment_method: booking.stripePaymentMethodId,
          capture_method: "manual",
          setup_future_usage: "off_session",
          automatic_payment_methods: { enabled: true, allow_redirects: "never" },
          payment_method_options: { card: { request_three_d_secure: "any" } },
          metadata: { kind: "booking_hold", userId: session.user.id, bookingId: id },
        });
        return NextResponse.json({ success: false, requiresAuthentication: true, clientSecret: hold.client_secret, paymentIntentId: hold.id, message: "Your bank needs to approve the new amount." }, { status: 402 });
      }
      const fresh = await stripe.paymentIntents.retrieve(newPaymentIntentId);
      const valid = fresh.customer === booking.stripeCustomerId && fresh.metadata?.kind === "booking_hold" && fresh.metadata.userId === session.user.id
        && fresh.metadata.bookingId === id && fresh.status === "requires_capture" && fresh.amount === needed;
      if (!valid) return NextResponse.json({ success: false, message: "That payment couldn't be verified. Please try again." }, { status: 400 });
      if (existing && existing.status === "requires_capture") await releaseHold(existing.id);
      paymentIntent = await captureHold(fresh.id);
    }
  } catch (error) {
    const stripeError = error as Stripe.errors.StripeError;
    log.warn({ err: error, bookingId: id }, "Capture at agreed fee failed");

    await prisma.booking.update({ where: { id }, data: { paymentStatus: "failed" } });

    await writeAuditLog({
      event: "payment_charge_failed",
      category: "payment",
      level: "warn",
      actorUserId: session.user.id,
      actorEmail: session.user.email ?? undefined,
      ipAddress: requestMetadata.ipAddress,
      userAgent: requestMetadata.userAgent,
      requestId: requestMetadata.requestId,
      targetType: "Booking",
      targetId: id,
      metadata: { reason: stripeError?.code ?? "unknown" },
    });

    if (booking.venue.user.email) {
      sendPaymentFailedEmail(
        { email: booking.venue.user.email, name: booking.venue.venueName },
        { artistName: booking.musician.stageName, eventDate: booking.eventDate }
      ).catch((err) => log.error({ err }, "Failed to send payment failed email"));
    }

    return NextResponse.json(
      { success: false, message: "The venue's payment method was declined. The booking has not been confirmed." },
      { status: 402 }
    );
  }

  const payoutReleaseAt = new Date(combineEventDateAndEndTime(booking.eventDate, booking.endTime).getTime() + 24 * 60 * 60 * 1000);

  await prisma.$transaction(async (tx) => {
    await tx.booking.update({
      where: { id },
      data: {
        status: "accepted",
        negotiationStatus: "none",
        proposedByUserId: null,
        fee: agreedFee,
        depositAmount: booking.paymentStructure === "deposit_balance" ? plan.firstChargeFee : booking.depositAmount,
        balanceDueAt: booking.paymentStructure === "deposit_balance" ? balanceDueAt(combineEventDateAndStartTime(booking.eventDate, booking.startTime)) : null,
        platformFeeRate: fees.platformFeeRate,
        platformFeeAmount: fees.platformFeeAmount,
        processorFeeEstimate: fees.processorFeeEstimate,
        totalChargeAmount: fees.totalChargeAmount,
        netPayoutAmount: fees.artistPayoutAmount,
        paymentStatus: "paid",
        stripePaymentIntentId: paymentIntent.id,
        payoutReleaseAt,
      },
    });

    await tx.marketplaceTransaction.create({
      data: {
        bookingId: id,
        provider: "stripe",
        providerPaymentId: paymentIntent.id,
        transactionType: booking.paymentStructure === "deposit_balance" ? "deposit" : "full",
        performanceFee: plan.firstChargeFee,
        platformFeeRate: fees.platformFeeRate,
        platformFeeAmount: fees.platformFeeAmount,
        processorFeeEstimate: fees.processorFeeEstimate,
        totalChargeAmount: fees.totalChargeAmount,
        artistPayoutAmount: fees.artistPayoutAmount,
        currency: booking.currency,
        status: "paid",
        paidAt: new Date(),
      },
    });
  });

  const updated = await prisma.booking.findUniqueOrThrow({ where: { id } });

  if (booking.venue.user.email) {
    sendBookingAcceptedEmail(
      { email: booking.venue.user.email, name: booking.venue.venueName },
      { artistName: booking.musician.stageName, eventDate: booking.eventDate, totalChargeAmount: updated.totalChargeAmount, currency: updated.currency, balanceDueAt: updated.balanceDueAt }
    ).catch((err) => log.error({ err }, "Failed to send booking accepted email"));
  }

  await writeAuditLog({
    event: `booking_${action}`,
    category: "booking",
    level: "info",
    actorUserId: session.user.id,
    actorEmail: session.user.email ?? undefined,
    ipAddress: requestMetadata.ipAddress,
    userAgent: requestMetadata.userAgent,
    requestId: requestMetadata.requestId,
    targetType: "Booking",
    targetId: id,
    metadata: { agreedFee },
  });

  return NextResponse.json({ success: true, data: updated });
}

/**
 * Accepting a booking the client will pay by bank (iDEAL / Bancontact): there is
 * no hold to capture. The agreed amount is fixed here and the client gets a
 * deadline to pay; the booking only counts as paid when the bank payment
 * succeeds (see confirmBankPayment). If they don't pay in time it is cancelled.
 */
async function acceptForBankPayment(
  booking: NonNullable<Awaited<ReturnType<typeof prisma.booking.findUnique>>> & {
    musician: { stageName: string; user: { email: string | null } };
    venue: { venueName: string; user: { email: string | null } };
  },
  requestMetadata: Awaited<ReturnType<typeof getRequestMetadata>>,
  session: Session,
  id: string,
  action: string
) {
  if (!bankPaymentsEnabled()) {
    return NextResponse.json({ success: false, message: "Paying by bank isn't available right now, so this booking can't be accepted yet." }, { status: 409 });
  }
  const now = new Date();
  const agreedFee = booking.proposedFee ?? booking.fee;
  const plan = planPayment({ structure: "full_sum", fee: agreedFee, currency: booking.currency, platformFeeRate: booking.platformFeeRate, method: "bank" });
  const fees = plan.first!;
  const dueAt = bankPaymentDeadline(now, combineEventDateAndStartTime(booking.eventDate, booking.startTime));
  if (dueAt.getTime() - now.getTime() < 12 * 60 * 60 * 1000) {
    return NextResponse.json({ success: false, message: "The event is too close for the client to pay by bank. Ask them to send a new request with a card." }, { status: 409 });
  }

  await prisma.booking.update({
    where: { id },
    data: {
      status: "accepted",
      negotiationStatus: "none",
      proposedByUserId: null,
      fee: agreedFee,
      platformFeeRate: fees.platformFeeRate,
      platformFeeAmount: fees.platformFeeAmount,
      processorFeeEstimate: fees.processorFeeEstimate,
      totalChargeAmount: fees.totalChargeAmount,
      netPayoutAmount: fees.artistPayoutAmount,
      paymentStatus: "pending",
      paymentDueAt: dueAt,
      paymentReminderSentAt: null,
    },
  });
  const updated = await prisma.booking.findUniqueOrThrow({ where: { id } });

  if (booking.venue.user.email) {
    sendBookingAcceptedEmail(
      { email: booking.venue.user.email, name: booking.venue.venueName },
      { artistName: booking.musician.stageName, eventDate: booking.eventDate, totalChargeAmount: updated.totalChargeAmount, currency: updated.currency, payBy: dueAt }
    ).catch((err) => log.error({ err }, "Failed to send booking accepted email"));
  }

  await writeAuditLog({
    event: `booking_${action}`,
    category: "booking",
    level: "info",
    actorUserId: session.user.id,
    actorEmail: session.user.email ?? undefined,
    ipAddress: requestMetadata.ipAddress,
    userAgent: requestMetadata.userAgent,
    requestId: requestMetadata.requestId,
    targetType: "Booking",
    targetId: id,
    metadata: { agreedFee, paymentMethodKind: "bank", paymentDueAt: dueAt.toISOString() },
  });
  return NextResponse.json({ success: true, data: updated });
}
