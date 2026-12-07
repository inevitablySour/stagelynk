import { isTimedProject } from "@/lib/cancellation-policy";
import { buildLateContext, projectTiming } from "@/lib/late-context";
import { serializeLate, type LateView } from "@/lib/booking-payment-plan";

/** Client-safe description of where a single-payment project stands. */
export const DELIVERY_REVIEW_WINDOW_MS = 72 * 60 * 60 * 1000;

export interface ProjectState {
  /** True for a single-payment project, the kind with a start and a delivery step. */
  timed: boolean;
  startedAt: string | null;
  deliveredAt: string | null;
  deliveryNote: string | null;
  approvedAt: string | null;
  /** When delivered work is approved automatically. */
  reviewBy: string | null;
  /** Deadline, extensions and late-fee stage while the work is still due. */
  late: LateView | null;
}

type ExtensionRow = { id: string; round: number; newDate: Date; reason: string; status: "pending" | "accepted" | "declined" };

export function serializeProject(b: { source: string; paymentStructure: string; dueDate: Date | null; eventDate: Date; createdAt: Date; workStartedAt: Date | null; deliveredAt: Date | null; deliveryNote: string | null; deliveryApprovedAt: Date | null; extensions?: ExtensionRow[]; waivers?: { stage: number }[] }): ProjectState {
  const timed = isTimedProject(b);
  const extensions = b.extensions ?? [];
  return {
    timed,
    late: timed && !b.deliveredAt ? serializeLate(buildLateContext({ ...projectTiming(b), extensions, waivedStages: (b.waivers ?? []).map((w) => w.stage) }), extensions) : null,
    startedAt: b.workStartedAt?.toISOString() ?? null,
    deliveredAt: b.deliveredAt?.toISOString() ?? null,
    deliveryNote: b.deliveryNote,
    approvedAt: b.deliveryApprovedAt?.toISOString() ?? null,
    reviewBy: b.deliveredAt ? new Date(b.deliveredAt.getTime() + DELIVERY_REVIEW_WINDOW_MS).toISOString() : null,
  };
}
