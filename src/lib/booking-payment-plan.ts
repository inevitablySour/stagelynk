import type { Booking, BookingExtension, BookingMilestone, LateFeeWaiver } from "@prisma/client";
import { buildLateContext, milestoneTiming, type LateContext } from "@/lib/late-context";

export interface ExtensionView { id: string; round: number; newDate: string; reason: string; status: "pending" | "accepted" | "declined" }

/** What the dashboards show about lateness for a project or a milestone. */
export interface LateView {
  originalDue: string;
  currentDue: string;
  /** Where the three stages end: original date, first extension, final date. */
  dates: { d0: string; d1: string; d2: string };
  stage: 0 | 1 | 2 | 3;
  windowDays: number;
  /** The late fee if the work were handed in right now, as a share (0 to 1). */
  feeNow: number;
  extensions: ExtensionView[];
  waivedStages: number[];
  canRequestMore: boolean;
}

export function serializeLate(ctx: LateContext, extensions: Pick<BookingExtension, "id" | "round" | "newDate" | "reason" | "status">[], now = new Date()): LateView {
  const stage = ctx.stageAt(now);
  return {
    originalDue: ctx.originalDue.toISOString(), currentDue: ctx.currentDue.toISOString(),
    dates: { d0: ctx.dates.d0.toISOString(), d1: ctx.dates.d1.toISOString(), d2: ctx.dates.d2.toISOString() },
    stage, windowDays: ctx.windowDays,
    feeNow: 0,
    extensions: extensions.map((e) => ({ id: e.id, round: e.round, newDate: e.newDate.toISOString(), reason: e.reason, status: e.status })),
    waivedStages: ctx.waivedStages,
    canRequestMore: !ctx.pending && ctx.accepted.length < 2 && stage < 3,
  };
}

export type MilestoneView = {
  id: string; label: string; amount: number;
  status: "pending" | "funded" | "submitted" | "approved" | "paid";
  dueDate: string | null; fundingDueAt: string | null; payoutReleaseAt: string | null;
  lateDays: number; lateFeePercent: number;
  late: LateView | null;
};

/** Serializable payment-structure details for the bookings dashboards. */
export type BookingPaymentPlan = {
  paymentStructure: "full_sum" | "deposit_balance" | "milestone";
  depositAmount: number;
  balanceDueAt: string | null;
  balanceChargedAt: string | null;
  balanceFailedAt: string | null;
  milestones: MilestoneView[];
};

type MilestoneWithLate = BookingMilestone & { extensions?: BookingExtension[]; waivers?: LateFeeWaiver[] };

export function serializePaymentPlan(
  b: Pick<Booking, "paymentStructure" | "depositAmount" | "balanceDueAt" | "balanceChargedAt" | "balanceFailedAt" | "dueDate" | "eventDate" | "createdAt"> & { milestones: MilestoneWithLate[] }
): BookingPaymentPlan {
  const now = new Date();
  return {
    paymentStructure: b.paymentStructure,
    depositAmount: b.depositAmount,
    balanceDueAt: b.balanceDueAt?.toISOString() ?? null,
    balanceChargedAt: b.balanceChargedAt?.toISOString() ?? null,
    balanceFailedAt: b.balanceFailedAt?.toISOString() ?? null,
    milestones: b.milestones.map((m) => {
      const active = m.status === "funded" || m.status === "submitted";
      const extensions = m.extensions ?? [];
      const ctx = buildLateContext({ ...milestoneTiming(b, m, b.milestones), extensions, waivedStages: (m.waivers ?? []).map((w) => w.stage) });
      return {
        id: m.id, label: m.label, amount: m.amount, status: m.status,
        dueDate: m.dueDate?.toISOString() ?? null, fundingDueAt: m.fundingDueAt?.toISOString() ?? null, payoutReleaseAt: m.payoutReleaseAt?.toISOString() ?? null,
        lateDays: m.lateDays, lateFeePercent: m.lateFeePercent,
        late: active ? serializeLate(ctx, extensions, now) : null,
      };
    }),
  };
}
