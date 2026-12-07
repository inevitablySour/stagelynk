import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { projectApplicationSchema } from "@/lib/validations";
import { getLogger } from "@/lib/logger";
import { validateApplicationPayment } from "@/lib/payment-structures";

const log = getLogger("api-musicians-projects-apply");

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user || session.user.role !== "musician") {
    return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  }

  const musician = await prisma.musicianProfile.findFirst({ where: { userId: session.user.id, user: { deletedAt: null } } });
  if (!musician) {
    return NextResponse.json({ success: false, message: "Profile not found" }, { status: 404 });
  }
  if (musician.strikePausedAt) {
    return NextResponse.json({ success: false, message: "New applications are paused on your account while our team reviews it. Contact support to find out more." }, { status: 403 });
  }

  const { id } = await params;
  const listing = await prisma.projectListing.findUnique({ where: { id }, include: { venue: { select: { venueName: true } } } });
  if (!listing || listing.status !== "published") {
    return NextResponse.json({ success: false, message: "This project is not accepting applications." }, { status: 404 });
  }

  const parsed = projectApplicationSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ success: false, message: "Invalid application", errors: parsed.error.flatten() }, { status: 400 });
  }

  const existing = await prisma.projectApplication.findUnique({
    where: { projectListingId_musicianId: { projectListingId: id, musicianId: musician.id } },
  });
  if (existing) {
    return NextResponse.json({ success: false, message: "You've already applied to this project." }, { status: 400 });
  }

  const agreedFee = parsed.data.proposedFee ?? listing.budgetMin;
  const payment = validateApplicationPayment(listing.offeredPaymentStructures, parsed.data, agreedFee);
  if (!payment.ok) return NextResponse.json({ success: false, message: payment.message }, { status: 400 });

  // Every project needs a firm date to deliver by. If the client didn't set a deadline, the creative commits to one.
  const today = new Date().toISOString().slice(0, 10);
  const lastMilestoneDate = payment.milestones?.[payment.milestones.length - 1]?.dueDate;
  const deliveryDate = listing.deadline ? null : parsed.data.proposedDeliveryDate ?? lastMilestoneDate ?? null;
  if (!listing.deadline && (!deliveryDate || deliveryDate <= today)) {
    return NextResponse.json({ success: false, message: "This project has no deadline, so say what date you'll deliver by (it must be in the future)." }, { status: 400 });
  }

  const application = await prisma.projectApplication.create({
    data: {
      proposedDeliveryDate: deliveryDate ? new Date(`${deliveryDate}T12:00:00Z`) : null,
      projectListingId: id,
      musicianId: musician.id,
      coverMessage: parsed.data.coverMessage ?? "",
      proposedFee: parsed.data.proposedFee,
      selectedPaymentStructure: payment.structure,
      proposedMilestones: payment.milestones ?? undefined,
    },
  });

  log.info({ applicationId: application.id }, "Project application submitted");

  return NextResponse.json({ success: true, data: application }, { status: 201 });
}
