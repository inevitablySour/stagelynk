import { isTimedProject } from "@/lib/cancellation-policy";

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
}

export function serializeProject(b: { source: string; paymentStructure: string; workStartedAt: Date | null; deliveredAt: Date | null; deliveryNote: string | null; deliveryApprovedAt: Date | null }): ProjectState {
  return {
    timed: isTimedProject(b),
    startedAt: b.workStartedAt?.toISOString() ?? null,
    deliveredAt: b.deliveredAt?.toISOString() ?? null,
    deliveryNote: b.deliveryNote,
    approvedAt: b.deliveryApprovedAt?.toISOString() ?? null,
    reviewBy: b.deliveredAt ? new Date(b.deliveredAt.getTime() + DELIVERY_REVIEW_WINDOW_MS).toISOString() : null,
  };
}
