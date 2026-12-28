import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { stripe, toMinorUnits } from "@/lib/stripe";
import { bookingRequestSchema } from "@/lib/validations";
import { calculateMarketplaceFees } from "@/lib/marketplace-fees";
import { platformFeeRateForVenue } from "@/lib/fee-tiers";
import { writeAuditLog } from "@/lib/audit-log";
import { sendBookingRequestEmail } from "@/lib/email-templates";
import { getRequestMetadata } from "@/lib/request-context";
import { getLogger } from "@/lib/logger";
import { recordVenueCard } from "@/lib/p2p-policy";
import { planPayment, DEFAULT_DEPOSIT_PERCENT } from "@/lib/payment-structures";
import { bankPaymentOffer } from "@/lib/bank-payments";
import { combineEventDateAndStartTime } from "@/lib/event-datetime";
import { ensureBookingConversation } from "@/lib/conversations";

const log = getLogger("api-bookings-post");
const NEGOTIATION_RESPONSE_WINDOW_MS = 48 * 60 * 60 * 1000;

export async function GET() {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  }

  if (session.user.role === "musician") {
    const musician = await prisma.musicianProfile.findUnique({ where: { userId: session.user.id } });
    if (!musician) return NextResponse.json({ success: false, message: "Profile not found" }, { status: 404 });

    const bookings = await prisma.booking.findMany({
      where: { musicianId: musician.id },
      include: { venue: { select: { venueName: true, location: true } } },
      orderBy: { eventDate: "desc" },
    });
    return NextResponse.json({ success: true, data: bookings });
  }

  if (session.user.role === "venue") {
    const venue = await prisma.venueProfile.findUnique({ where: { userId: session.user.id } });
    if (!venue) return NextResponse.json({ success: false, message: "Profile not found" }, { status: 404 });

    const bookings = await prisma.booking.findMany({
      where: { venueId: venue.id },
      include: { musician: { select: { stageName: true } } },
      orderBy: { eventDate: "desc" },
    });
    return NextResponse.json({ success: true, data: bookings });
  }

  return NextResponse.json({ success: true, data: [] });
}

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user || session.user.role !== "venue") {
    return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  }

  const venue = await prisma.venueProfile.findUnique({ where: { userId: session.user.id } });
  if (!venue) {
    return NextResponse.json({ success: false, message: "Venue profile not found" }, { status: 404 });
  }

  const body = await request.json();
  const parsed = bookingRequestSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ success: false, message: "Invalid booking request", errors: parsed.error.flatten() }, { status: 400 });
  }
  const payByBank = parsed.data.paymentMethodKind === "bank";

  if (!payByBank && (!venue.stripeCustomerId || !parsed.data.paymentMethodId)) {
    return NextResponse.json(
      { success: false, message: "Unable to verify payment method. Please try again." },
      { status: 400 }
    );
  }

  const musician = await prisma.musicianProfile.findUnique({
    where: { id: parsed.data.musicianId, user: { deletedAt: null } },
    include: { user: { select: { email: true } } },
  });
  if (!musician) {
    return NextResponse.json({ success: false, message: "Musician not found" }, { status: 404 });
  }
  if (musician.userId === session.user.id) {
    return NextResponse.json({ success: false, message: "You cannot book your own profile." }, { status: 400 });
  }

  // Direct hires default to the full sum; the venue may propose a deposit with
  // the balance charged about 48 hours before the event.
  const paymentStructure = parsed.data.paymentStructure ?? "full_sum";
  const plan = planPayment({ structure: paymentStructure, fee: parsed.data.fee, currency: parsed.data.currency ?? "EUR", depositPercent: parsed.data.depositPercent ?? DEFAULT_DEPOSIT_PERCENT, platformFeeRate: await platformFeeRateForVenue(venue.id), method: payByBank ? "bank" : "card" });
  const fees = plan.first ?? calculateMarketplaceFees(parsed.data.fee, { currency: parsed.data.currency, method: payByBank ? "bank" : "card" });

  if (payByBank) {
    const offer = bankPaymentOffer({ fee: parsed.data.fee, currency: parsed.data.currency ?? "EUR", structure: paymentStructure, eventStart: combineEventDateAndStartTime(new Date(parsed.data.eventDate), parsed.data.startTime) });
    if (!offer.available) {
      const messages = {
        disabled: "Paying by bank isn't available yet.",
        currency: "Paying by bank is only available for bookings in euros.",
        structure: "Paying by bank is only available when the whole amount is paid at once.",
        amount: "Paying by bank isn't available for a booking this small.",
        too_soon: "Paying by bank needs at least three days before the event. Please pay by card instead.",
      } as const;
      return NextResponse.json({ success: false, message: messages[offer.reason] }, { status: 400 });
    }
  } else {
    const paymentMethod = await stripe.paymentMethods.retrieve(parsed.data.paymentMethodId!);
    if (paymentMethod.customer !== venue.stripeCustomerId) {
      return NextResponse.json(
        { success: false, message: "That payment method is not valid for your account." },
        { status: 400 }
      );
    }
  }

  // Direct Hires place a manual-capture pre-authorization hold at request
  // time (not a charge). The client authenticates it with their bank (3D
  // Secure) in the browser, which is what moves liability for fraud disputes
  // to the card issuer. The artist then has 48 hours to accept, decline or
  // counter; the hold is captured on acceptance, cancelled on decline/expiry.
  // Two steps: 1) no paymentIntentId: create the hold and return a client
  // secret; 2) with the authenticated paymentIntentId: verify it and create the
  // booking. See .claude/skills/stripe-connect/SKILL.md.
  const currency = (parsed.data.currency ?? "EUR").toLowerCase();
  const expectedAmount = toMinorUnits(fees.totalChargeAmount);
  let paymentIntent: Stripe.PaymentIntent | null = null;
  // Paying by bank takes no hold: nothing is charged until the creator accepts and the client pays.
  if (!payByBank) try {
    if (!parsed.data.paymentIntentId) {
      void recordVenueCard(venue.id, parsed.data.paymentMethodId!);
      const hold = await stripe.paymentIntents.create({
        amount: expectedAmount,
        currency,
        customer: venue.stripeCustomerId!,
        payment_method: parsed.data.paymentMethodId!,
        capture_method: "manual",
        // Lets later charges on this booking (a deposit's balance) go through without asking the bank again.
        setup_future_usage: "off_session",
        automatic_payment_methods: { enabled: true, allow_redirects: "never" },
        payment_method_options: { card: { request_three_d_secure: "any" } },
        metadata: { kind: "booking_hold", userId: session.user.id, musicianId: musician.id, venueId: venue.id },
      });
      return NextResponse.json({ success: true, requiresAuthentication: true, clientSecret: hold.client_secret, paymentIntentId: hold.id });
    }
    paymentIntent = await stripe.paymentIntents.retrieve(parsed.data.paymentIntentId);
    const valid = paymentIntent.customer === venue.stripeCustomerId
      && paymentIntent.metadata?.kind === "booking_hold"
      && paymentIntent.metadata.userId === session.user.id
      && paymentIntent.metadata.musicianId === musician.id
      && paymentIntent.status === "requires_capture"
      && paymentIntent.amount === expectedAmount
      && paymentIntent.currency === currency;
    if (!valid || await prisma.booking.findFirst({ where: { stripePaymentIntentId: paymentIntent.id }, select: { id: true } })) {
      return NextResponse.json({ success: false, message: "That payment couldn't be verified. Please try again." }, { status: 400 });
    }
  } catch (error) {
    log.warn({ err: error }, "Pre-authorization hold failed at booking request time");
    return NextResponse.json(
      { success: false, message: "We couldn't place a hold on your payment method. Please check your card and try again." },
      { status: 402 }
    );
  }

  const booking = await prisma.booking.create({
    data: {
      musicianId: musician.id,
      venueId: venue.id,
      title: parsed.data.title ?? "Gig booking",
      eventType: parsed.data.eventType ?? "Live performance",
      eventDate: new Date(parsed.data.eventDate),
      startTime: parsed.data.startTime,
      endTime: parsed.data.endTime,
      venueAddress: parsed.data.venueAddress ?? "",
      audienceSize: parsed.data.audienceSize,
      loadInTime: parsed.data.loadInTime,
      soundcheckTime: parsed.data.soundcheckTime,
      setupNotes: parsed.data.setupNotes,
      requiredServices: parsed.data.requiredServices ?? [],
      equipmentProvided: parsed.data.equipmentProvided ?? [],
      contactName: parsed.data.contactName,
      contactEmail: parsed.data.contactEmail,
      contactPhone: parsed.data.contactPhone,
      notes: parsed.data.notes,
      fee: parsed.data.fee,
      currency: parsed.data.currency ?? "EUR",
      depositAmount: paymentStructure === "deposit_balance" ? plan.firstChargeFee : 0,
      paymentStructure,
      platformFeeRate: fees.platformFeeRate,
      platformFeeAmount: fees.platformFeeAmount,
      processorFeeEstimate: fees.processorFeeEstimate,
      totalChargeAmount: fees.totalChargeAmount,
      netPayoutAmount: fees.artistPayoutAmount,
      source: "direct_request",
      status: "pending",
      paymentStatus: payByBank ? "pending" : "authorized",
      paymentMethodKind: payByBank ? "bank" : "card",
      stripeCustomerId: venue.stripeCustomerId,
      stripePaymentMethodId: payByBank ? null : parsed.data.paymentMethodId,
      stripePaymentIntentId: paymentIntent?.id ?? null,
      negotiationStatus: "pending_response",
      proposedFee: parsed.data.fee,
      responseDeadline: new Date(Date.now() + NEGOTIATION_RESPONSE_WINDOW_MS),
    },
  });
  // Each booking request opens a conversation between the client and the creative.
  await ensureBookingConversation(booking.id).catch((err) => log.error({ err }, "Failed to open booking conversation"));

  const requestMetadata = await getRequestMetadata();
  await writeAuditLog({
    event: "booking_request_create",
    category: "booking",
    level: "info",
    actorUserId: session.user.id,
    actorEmail: session.user.email ?? undefined,
    ipAddress: requestMetadata.ipAddress,
    userAgent: requestMetadata.userAgent,
    requestId: requestMetadata.requestId,
    targetType: "Booking",
    targetId: booking.id,
  });

  if (musician.user.email) {
    sendBookingRequestEmail(
      { email: musician.user.email, name: musician.stageName },
      { venueName: venue.venueName, eventDate: booking.eventDate, fee: booking.fee, currency: booking.currency, bookingId: booking.id }
    ).catch((err) => log.error({ err }, "Failed to send booking request email"));
  }

  return NextResponse.json({ success: true, data: booking }, { status: 201 });
}
