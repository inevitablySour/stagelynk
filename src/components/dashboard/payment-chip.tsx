import { Badge } from "@/components/ui/badge";
import { describePaymentState, type PaymentStateInput } from "@/lib/payment-state";

const VARIANT = { neutral: "secondary", success: "success", warning: "warning", danger: "destructive" } as const;

/** Where the money is on a booking, as a chip plus an optional one-line explanation. */
export function PaymentChip({ booking, viewer, showDetail = false }: { booking: PaymentStateInput; viewer: "client" | "creative"; showDetail?: boolean }) {
  const state = describePaymentState(booking, viewer);
  return (
    <span className="inline-flex flex-col items-start gap-0.5">
      <Badge variant={VARIANT[state.tone]} title={state.detail}>{state.label}</Badge>
      {showDetail && state.detail && <span className="text-xs text-muted">{state.detail}</span>}
    </span>
  );
}
