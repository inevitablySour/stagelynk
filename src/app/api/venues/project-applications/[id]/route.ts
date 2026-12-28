import { FIRST_FUNDING_WINDOW_MS } from "@/lib/milestones";
import { NextResponse } from "next/server";
import { z } from "zod/v4";
import type Stripe from "stripe";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { stripe, toMinorUnits } from "@/lib/stripe";
import { calculateMarketplaceFees } from "@/lib/marketplace-fees";
import { platformFeeRateForVenue } from "@/lib/fee-tiers";
import { writeAuditLog } from "@/lib/audit-log";
import { getLogger } from "@/lib/logger";
import { recordVenueCard } from "@/lib/p2p-policy";
import { planPayment, balanceDueAt, type MilestoneInput } from "@/lib/payment-structures";
import { ensureBookingConversation } from "@/lib/conversations";

const log = getLogger("api-venues-project-applications");

const decisionSchema = z.object({
  decision: z.enum(["accept", "decline"]),
  // Second step: the client has authenticated the payment with their bank.
  paymentIntentId: z.string().optional(),
});

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user || session.user.role !== "venue") {
    return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  }

  const venue = await prisma.venueProfile.findFirst({ where: { userId: session.user.id, user: { deletedAt: null } } });
  if (!venue) {
    return NextResponse.json({ success: false, message: "Venue profile not found" }, { status: 404 });
  }

  const application = await prisma.projectApplication.findFirst({
    where: { id, projectListing: { venueId: venue.id }, musician: { user: { deletedAt: null } } },
    include: { projectListing: true, musician: { include: { user: { select: { email: true } } } } },
  });
  if (!application) {
    return NextResponse.json({ success: false, message: "Application not found" }, { status: 404 });
  }

  const parsed = decisionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ success: false, message: "Invalid decision" }, { status: 400 });
  }

  if (application.status !== "submitted") {
    return NextResponse.json({ success: false, message: "This application has already been decided." }, { status: 409 });
  }

  if (parsed.data.decision === "decline") {
    await prisma.projectApplication.update({ where: { id }, data: { status: "declined" } });
    return NextResponse.json({ success: true });
  }

  if (!venue.stripeCustomerId) {
    return NextResponse.json({ success: false, message: "Add a default card in Payment Methods first." }, { status: 400 });
  }
  const customer = await stripe.customers.retrieve(venue.stripeCustomerId);
  const paymentMethod = !customer.deleted ? customer.invoice_settings.default_payment_method : null;
  const paymentMethodId = typeof paymentMethod === "string" ? paymentMethod : paymentMethod?.id;
  if (!paymentMethodId) {
    return NextResponse.json({ success: false, message: "Choose a default card in Payment Methods first." }, { status: 400 });
  }

  const fee = application.proposedFee ?? application.projectListing.budgetMin;
  if (fee <= 0) {
    return NextResponse.json({ success: false, message: "No agreed fee for this application. Have the artist propose one." }, { status: 400 });
  }
  const structure = application.selectedPaymentStructure;
  const milestones = Array.isArray(application.proposedMilestones) ? application.proposedMilestones as MilestoneInput[] : [];
  if (structure === "milestone" && milestones.length < 2) {
    return NextResponse.json({ success: false, message: "This application has no milestone plan." }, { status: 400 });
  }
  const plan = planPayment({ structure, fee, currency: application.projectListing.currency, depositPercent: application.projectListing.depositPercent, platformFeeRate: await platformFeeRateForVenue(venue.id) });
  const fees = plan.first ?? calculateMarketplaceFees(0, { currency: application.projectListing.currency, passProcessorFeeToVenue: false });

  void recordVenueCard(venue.id, paymentMethodId);

  try {
    // Milestone projects charge nothing up front; each milestone is charged on approval.
    // Otherwise the client authenticates the payment with their bank (3D Secure) in the
    // browser first: step 1 creates the payment and returns a client secret, step 2
    // arrives with the authenticated payment and creates the booking.
    let paymentIntent: Stripe.PaymentIntent | null = null;
    if (structure !== "milestone") {
      const expected = toMinorUnits(fees.totalChargeAmount);
      if (!parsed.data.paymentIntentId) {
        const created = await stripe.paymentIntents.create({
          amount: expected,
          currency: application.projectListing.currency.toLowerCase(),
          customer: venue.stripeCustomerId!,
          payment_method: paymentMethodId,
          setup_future_usage: "off_session",
          automatic_payment_methods: { enabled: true, allow_redirects: "never" },
          payment_method_options: { card: { request_three_d_secure: "any" } },
          metadata: { projectApplicationId: application.id, source: "project_application", userId: session.user.id },
        });
        return NextResponse.json({ success: false, requiresAuthentication: true, clientSecret: created.client_secret, paymentIntentId: created.id, message: "Your bank needs to approve the payment." }, { status: 402 });
      }
      paymentIntent = await stripe.paymentIntents.retrieve(parsed.data.paymentIntentId);
      const valid = paymentIntent.customer === venue.stripeCustomerId && paymentIntent.metadata?.projectApplicationId === application.id
        && paymentIntent.metadata.userId === session.user.id && paymentIntent.status === "succeeded" && paymentIntent.amount === expected;
      if (!valid) return NextResponse.json({ success: false, message: "That payment couldn't be verified. Please try again." }, { status: 400 });
      if (await prisma.booking.findFirst({ where: { stripePaymentIntentId: paymentIntent.id }, select: { id: true } })) {
        return NextResponse.json({ success: false, message: "That payment was already used." }, { status: 409 });
      }
    }

    // Every project has a firm date: the client's deadline, the creative's committed delivery date, or the last milestone's date.
    const lastMilestoneDue = milestones[milestones.length - 1]?.dueDate;
    const deadlineDate = application.projectListing.deadline ?? application.proposedDeliveryDate ?? (lastMilestoneDue ? new Date(`${lastMilestoneDue}T12:00:00Z`) : null);
    if (!deadlineDate) {
      return NextResponse.json({ success: false, message: "This application has no delivery date. Ask the creative to apply again with one." }, { status: 400 });
    }
    const now = new Date();

    const result = await prisma.$transaction(async (tx) => {
      const booking = await tx.booking.create({
        data: {
          musicianId: application.musicianId,
          venueId: venue.id,
          projectApplicationId: application.id,
          title: application.projectListing.title,
          eventType: "Project",
          eventDate: deadlineDate,
          dueDate: deadlineDate,
          startTime: "00:00",
          endTime: "00:00",
          fee,
          paymentStructure: structure,
          depositAmount: structure === "deposit_balance" ? plan.firstChargeFee : 0,
          balanceDueAt: structure === "deposit_balance" ? balanceDueAt(deadlineDate) : null,
          currency: application.projectListing.currency,
          platformFeeRate: fees.platformFeeRate,
          platformFeeAmount: fees.platformFeeAmount,
          processorFeeEstimate: fees.processorFeeEstimate,
          totalChargeAmount: fees.totalChargeAmount,
          netPayoutAmount: fees.artistPayoutAmount,
          stripeCustomerId: venue.stripeCustomerId,
          stripePaymentMethodId: paymentMethodId,
          stripePaymentIntentId: paymentIntent?.id ?? null,
          status: "accepted",
          paymentStatus: structure === "milestone" ? "authorized" : "paid",
          source: "project_application",
          payoutReleaseAt: new Date(deadlineDate.getTime() + 86400000),
        },
      });
      await ensureBookingConversation(booking.id, tx);
      await tx.projectApplication.update({ where: { id: application.id }, data: { status: "accepted" } });
      await tx.projectListing.update({ where: { id: application.projectListingId }, data: { status: "filled" } });
      if (structure === "milestone") {
        // Nothing is charged yet: the client funds the first milestone within 72 hours, and each later one after the one before is approved.
        await tx.bookingMilestone.createMany({
          data: milestones.map((m, order) => ({
            bookingId: booking.id, label: m.label, amount: m.amount, order,
            dueDate: m.dueDate ? new Date(`${m.dueDate}T12:00:00Z`) : new Date(now.getTime() + ((order + 1) * (deadlineDate.getTime() - now.getTime())) / milestones.length),
            fundingDueAt: order === 0 ? new Date(now.getTime() + FIRST_FUNDING_WINDOW_MS) : null,
          })),
        });
      }
      if (paymentIntent) await tx.marketplaceTransaction.create({
        data: {
          bookingId: booking.id,
          provider: "stripe",
          providerPaymentId: paymentIntent.id,
          transactionType: structure === "deposit_balance" ? "deposit" : "full",
          performanceFee: plan.firstChargeFee,
          platformFeeRate: fees.platformFeeRate,
          platformFeeAmount: fees.platformFeeAmount,
          processorFeeEstimate: fees.processorFeeEstimate,
          totalChargeAmount: fees.totalChargeAmount,
          artistPayoutAmount: fees.artistPayoutAmount,
          currency: application.projectListing.currency,
          status: "paid",
          paidAt: new Date(),
        },
      });
      return booking;
    });

    await writeAuditLog({
      event: "project_application_accept",
      category: "booking",
      level: "info",
      actorUserId: session.user.id,
      targetType: "Booking",
      targetId: result.id,
    });

    return NextResponse.json({ success: true, data: { booking: result } });
  } catch (error) {
    log.warn({ err: error, applicationId: id }, "Project application accept-charge failed");
    return NextResponse.json({ success: false, message: "The charge couldn't be completed. Check the payment method and try again." }, { status: 402 });
  }
}
