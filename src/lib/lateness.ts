import type { BookingMilestone } from "@prisma/client";
import { prisma } from "@/lib/db";
import { checkExtensionRequest, type LateFeeResult } from "@/lib/late-fees";
import { buildLateContext, lateFeeAt, milestoneTiming, projectTiming, type LateContext } from "@/lib/late-context";
import { writeAuditLog } from "@/lib/audit-log";
import { sendExtensionDecisionEmail, sendExtensionRequestEmail } from "@/lib/email-templates";
import { getLogger } from "@/lib/logger";

const log = getLogger("lateness");

export class LatenessError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

type BookingBase = { id: string; dueDate: Date | null; eventDate: Date; createdAt: Date };

export type { LateContext } from "@/lib/late-context";

/** Works out the dates, extensions and waivers that decide how late a project or milestone is. */
export async function loadLateContext(booking: BookingBase & { milestones?: BookingMilestone[] }, milestone?: BookingMilestone): Promise<LateContext> {
  const [extensions, waivers] = await Promise.all([
    prisma.bookingExtension.findMany({ where: { bookingId: booking.id, milestoneId: milestone?.id ?? null }, orderBy: { round: "asc" } }),
    prisma.lateFeeWaiver.findMany({ where: { bookingId: booking.id, milestoneId: milestone?.id ?? null } }),
  ]);
  const timing = milestone ? milestoneTiming(booking, milestone, booking.milestones ?? []) : projectTiming(booking);
  return buildLateContext({ ...timing, extensions, waivedStages: waivers.map((w) => w.stage) });
}

function feeFor(ctx: LateContext, deliveredAt: Date): LateFeeResult {
  return lateFeeAt(ctx, deliveredAt);
}
export const lateFeeForProject = feeFor;
export const lateFeeForMilestone = feeFor;

/** The target of an extension or waiver: the whole project, or one milestone. */
async function loadTarget(bookingId: string, milestoneId?: string | null) {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: {
      milestones: true,
      musician: { select: { id: true, userId: true, stageName: true, user: { select: { email: true } } } },
      venue: { select: { id: true, userId: true, venueName: true, user: { select: { email: true } } } },
    },
  });
  if (!booking) throw new LatenessError("Booking not found", 404);
  const milestone = milestoneId ? booking.milestones.find((m) => m.id === milestoneId) : undefined;
  if (milestoneId && !milestone) throw new LatenessError("Milestone not found", 404);
  if (milestone) {
    if (booking.paymentStructure !== "milestone") throw new LatenessError("Not a milestone booking.");
    if (milestone.status !== "funded") throw new LatenessError("Only a funded milestone that hasn't been submitted can be extended.", 409);
  } else {
    if (booking.source !== "project_application" || booking.paymentStructure === "milestone") throw new LatenessError("Late fees and extra time only apply to projects.");
    if (booking.deliveredAt) throw new LatenessError("The work has already been delivered.", 409);
  }
  if (booking.status !== "accepted") throw new LatenessError("This booking isn't active.", 409);
  return { booking, milestone };
}

/** The creative asks the client for more time. The late fee still counts from the original date unless the client waives it. */
export async function requestExtension(params: { bookingId: string; milestoneId?: string | null; newDate: Date; reason: string; now?: Date }) {
  const now = params.now ?? new Date();
  const { booking, milestone } = await loadTarget(params.bookingId, params.milestoneId);
  const ctx = await loadLateContext(booking, milestone);
  const check = checkExtensionRequest({
    newDate: params.newDate, currentDue: ctx.currentDue, originalDue: ctx.originalDue, start: milestone?.fundedAt ?? ctx.start,
    acceptedCount: ctx.accepted.length, hasPending: Boolean(ctx.pending), dates: ctx.dates, now,
  });
  if (!check.ok) throw new LatenessError(check.message);
  const extension = await prisma.bookingExtension.create({ data: { bookingId: booking.id, milestoneId: milestone?.id ?? null, round: check.round, newDate: params.newDate, reason: params.reason } });
  await writeAuditLog({ event: "extension_requested", category: "booking", level: "info", targetType: "BookingExtension", targetId: extension.id, metadata: { bookingId: booking.id, round: check.round } });
  if (booking.venue.user.email) {
    sendExtensionRequestEmail({ email: booking.venue.user.email, name: booking.venue.venueName }, {
      artistName: booking.musician.stageName, title: milestone ? `${booking.title}: ${milestone.label}` : booking.title,
      currentDue: ctx.currentDue, newDate: params.newDate, reason: params.reason, round: check.round,
    }).catch((err) => log.error({ err }, "Extension request email failed"));
  }
  return extension;
}

/** The client accepts or declines a request for more time. Accepting can also waive the late fee for that stage. */
export async function decideExtension(params: { extensionId: string; clientUserId: string; decision: "accept" | "decline"; waiveFee?: boolean; now?: Date }) {
  const now = params.now ?? new Date();
  const extension = await prisma.bookingExtension.findUnique({ where: { id: params.extensionId } });
  if (!extension) throw new LatenessError("Request not found", 404);
  const { booking, milestone } = await loadTarget(extension.bookingId, extension.milestoneId);
  if (booking.venue.userId !== params.clientUserId) throw new LatenessError("Request not found", 404);
  if (extension.status !== "pending") throw new LatenessError("This request has already been answered.", 409);

  const claimed = await prisma.bookingExtension.updateMany({ where: { id: extension.id, status: "pending" }, data: { status: params.decision === "accept" ? "accepted" : "declined", decidedAt: now } });
  if (!claimed.count) throw new LatenessError("This request has already been answered.", 409);
  if (params.decision === "accept" && params.waiveFee) await addWaiver(booking.id, milestone?.id ?? null, extension.round);
  await writeAuditLog({ event: `extension_${params.decision}`, category: "booking", level: "info", actorUserId: params.clientUserId, targetType: "BookingExtension", targetId: extension.id, metadata: { waiveFee: Boolean(params.waiveFee) } });
  if (booking.musician.user.email) {
    sendExtensionDecisionEmail({ email: booking.musician.user.email, name: booking.musician.stageName }, {
      title: milestone ? `${booking.title}: ${milestone.label}` : booking.title, accepted: params.decision === "accept", newDate: extension.newDate, waived: Boolean(params.waiveFee) && params.decision === "accept",
    }).catch((err) => log.error({ err }, "Extension decision email failed"));
  }
}

async function addWaiver(bookingId: string, milestoneId: string | null, stage: number) {
  const existing = await prisma.lateFeeWaiver.findFirst({ where: { bookingId, milestoneId, stage } });
  if (!existing) await prisma.lateFeeWaiver.create({ data: { bookingId, milestoneId, stage } });
}

/** The client waives the late fee for one stage. It can't be undone. */
export async function waiveLateFee(params: { bookingId: string; milestoneId?: string | null; stage: 1 | 2; clientUserId: string }) {
  const booking = await prisma.booking.findUnique({ where: { id: params.bookingId }, select: { venue: { select: { userId: true } }, status: true, milestones: { select: { id: true, status: true } } } });
  if (!booking || booking.venue.userId !== params.clientUserId) throw new LatenessError("Booking not found", 404);
  if (booking.status !== "accepted") throw new LatenessError("This booking isn't active.", 409);
  if (params.milestoneId) {
    const milestone = booking.milestones.find((m) => m.id === params.milestoneId);
    if (!milestone || (milestone.status !== "funded" && milestone.status !== "submitted")) throw new LatenessError("This milestone isn't in progress.", 409);
  }
  await addWaiver(params.bookingId, params.milestoneId ?? null, params.stage);
  await writeAuditLog({ event: "late_fee_waived", category: "booking", level: "info", actorUserId: params.clientUserId, targetType: "Booking", targetId: params.bookingId, metadata: { stage: params.stage, milestoneId: params.milestoneId ?? null } });
}

/** A request the client leaves unanswered for 3 days counts as declined, so the creative isn't left waiting. */
export async function decideExpiredExtensions(now = new Date()) {
  const expired = await prisma.bookingExtension.updateMany({
    where: { status: "pending", createdAt: { lte: new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000) } },
    data: { status: "declined", decidedAt: now },
  });
  return expired.count;
}
