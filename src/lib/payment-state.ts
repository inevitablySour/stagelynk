import { APP_NAME } from "@/config";

/**
 * One plain-language answer to "where is the money on this booking?", for the
 * client and the creative. Used for the payment chip on every booking row.
 */

export type PaymentTone = "neutral" | "success" | "warning" | "danger";

export interface PaymentStateInput {
  status: string;
  paymentStatus?: string | null;
  payoutStatus?: string | null;
  payoutReleaseAt?: string | Date | null;
}

export interface PaymentState {
  label: string;
  tone: PaymentTone;
  /** One sentence of context, shown under or beside the chip. */
  detail?: string;
}

const day = (value: string | Date) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(new Date(value));

export function describePaymentState(b: PaymentStateInput, viewer: "client" | "creative"): PaymentState {
  const pay = b.paymentStatus ?? "pending";
  const payout = b.payoutStatus ?? "pending";

  if (pay === "refunded") return { label: "Refunded", tone: "neutral", detail: viewer === "client" ? "The money went back to your card." : "The client was refunded, so there's no payout." };
  if (pay === "partially_refunded" && payout !== "paid") return { label: "Partly refunded", tone: "warning", detail: viewer === "client" ? "Part of the payment went back to your card." : "Part was refunded to the client; the rest is still paid out to you." };
  if (pay === "failed") return { label: "Payment failed", tone: "danger", detail: viewer === "client" ? "Your card was declined. Check your saved card." : "The client's card was declined. We'll let you know when it's sorted." };
  if (pay === "cancelled") return { label: viewer === "client" ? "Hold released" : "Not charged", tone: "neutral", detail: viewer === "client" ? "Nothing was charged." : undefined };

  if (pay === "authorized") {
    return viewer === "client"
      ? { label: "Card on hold", tone: "neutral", detail: "Not charged yet. It's charged only if the creative accepts." }
      : { label: "Card on hold", tone: "neutral", detail: "The client's card is on hold. Accepting charges it." };
  }

  if (pay === "paid" || pay === "partially_refunded") {
    if (payout === "paid") return { label: viewer === "client" ? "Paid, creative paid" : "Paid out", tone: "success" };
    if (payout === "failed") return { label: viewer === "client" ? "Charged" : "Payout failed", tone: viewer === "client" ? "success" : "danger", detail: viewer === "creative" ? "Check your payout account on the Payouts page." : undefined };
    if (payout === "cancelled") return { label: "Charged", tone: "neutral", detail: viewer === "creative" ? "This payout was cancelled." : undefined };
    const when = b.payoutReleaseAt ? day(b.payoutReleaseAt) : null;
    return viewer === "client"
      ? { label: "Charged", tone: "success", detail: when ? `Held by ${APP_NAME} until ${when}, then paid to the creative.` : `Held by ${APP_NAME} until after the event, then paid to the creative.` }
      : { label: when ? `Payout ${when}` : "Payout after the event", tone: "success", detail: when ? undefined : "Paid 1 to 7 days after the event, depending on account history." };
  }

  // Nothing has been charged yet.
  if (b.status === "declined" || b.status === "cancelled") return { label: "Not charged", tone: "neutral" };
  return { label: "Not charged yet", tone: "neutral", detail: viewer === "client" ? "You pay when the creative accepts." : undefined };
}
