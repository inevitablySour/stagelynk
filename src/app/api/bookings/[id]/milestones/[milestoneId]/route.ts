import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { auth } from "@/lib/auth";
import { getLogger } from "@/lib/logger";
import { approveMilestone, confirmFunding, createFundingIntent, loadMilestoneBooking, MilestoneError, submitMilestone } from "@/lib/milestones";
import { decideExtension, LatenessError, requestExtension, waiveLateFee } from "@/lib/lateness";

const log = getLogger("api-booking-milestones");

const bodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("fund"), paymentIntentId: z.string().optional() }),
  z.object({ action: z.literal("submit") }),
  z.object({ action: z.literal("approve") }),
  z.object({ action: z.literal("request-extension"), newDate: z.iso.datetime({ offset: true }).or(z.iso.date()), reason: z.string().trim().min(5, "Say why you need more time").max(1000) }),
  z.object({ action: z.literal("decide-extension"), extensionId: z.string(), decision: z.enum(["accept", "decline"]), waiveFee: z.boolean().optional() }),
  z.object({ action: z.literal("waive"), stage: z.union([z.literal(1), z.literal(2)]) }),
]);

/**
 * Milestone bookings. The client prepays each milestone before the creative
 * starts it (the money is held, not paid out); the creative submits it; the
 * client approves it, which releases it to the creative after the payout hold
 * and opens the next milestone for funding. Lateness has its own actions:
 * asking for more time, answering that request, and waiving a late fee.
 * Separate charges and transfers, never application_fee_amount.
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string; milestoneId: string }> }) {
  const { id, milestoneId } = await params;
  const session = await auth();
  if (!session?.user) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ success: false, message: parsed.error.issues[0]?.message ?? "Invalid action." }, { status: 400 });

  const booking = await loadMilestoneBooking(id);
  if (!booking) return NextResponse.json({ success: false, message: "Booking not found" }, { status: 404 });
  const isMusician = session.user.role === "musician" && booking.musician.userId === session.user.id;
  const isVenue = session.user.role === "venue" && booking.venue.userId === session.user.id;
  if (!isMusician && !isVenue) return NextResponse.json({ success: false, message: "Booking not found" }, { status: 404 });
  if (!booking.milestones.some((m) => m.id === milestoneId)) return NextResponse.json({ success: false, message: "Milestone not found." }, { status: 404 });

  const forbid = (who: string) => NextResponse.json({ success: false, message: `Only ${who} can do this.` }, { status: 403 });
  const body = parsed.data;
  try {
    switch (body.action) {
      case "fund": {
        if (!isVenue) return forbid("the client");
        if (!body.paymentIntentId) return NextResponse.json({ success: false, requiresAuthentication: true, ...(await createFundingIntent(booking, milestoneId, session.user.id)), message: "Your bank needs to approve the payment." }, { status: 402 });
        await confirmFunding(booking, milestoneId, session.user.id, body.paymentIntentId);
        return NextResponse.json({ success: true });
      }
      case "submit":
        if (!isMusician) return forbid("the creative");
        await submitMilestone(booking, milestoneId);
        return NextResponse.json({ success: true });
      case "approve": {
        if (!isVenue) return forbid("the client");
        const result = await approveMilestone(booking, milestoneId, session.user.id);
        return NextResponse.json({ success: true, data: { lateFeePercent: result.lateFee.percent, lateDays: result.lateFee.lateDays, payoutReleaseAt: result.payoutReleaseAt, nextMilestoneId: result.next } });
      }
      case "request-extension":
        if (!isMusician) return forbid("the creative");
        await requestExtension({ bookingId: id, milestoneId, newDate: new Date(body.newDate), reason: body.reason });
        return NextResponse.json({ success: true });
      case "decide-extension":
        if (!isVenue) return forbid("the client");
        await decideExtension({ extensionId: body.extensionId, clientUserId: session.user.id, decision: body.decision, waiveFee: body.waiveFee });
        return NextResponse.json({ success: true });
      case "waive":
        if (!isVenue) return forbid("the client");
        await waiveLateFee({ bookingId: id, milestoneId, stage: body.stage, clientUserId: session.user.id });
        return NextResponse.json({ success: true });
    }
  } catch (error) {
    if (error instanceof MilestoneError || error instanceof LatenessError) return NextResponse.json({ success: false, message: error.message }, { status: error.status });
    const stripeError = error as { type?: string };
    if (stripeError?.type?.startsWith("Stripe")) {
      log.warn({ err: error, milestoneId }, "Milestone payment failed");
      return NextResponse.json({ success: false, message: "The payment couldn't be completed. Check the saved card and try again." }, { status: 402 });
    }
    log.error({ err: error, milestoneId }, "Milestone action failed");
    return NextResponse.json({ success: false, message: "That didn't go through. Please try again." }, { status: 500 });
  }
}
