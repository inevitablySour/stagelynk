import { FlaskConical } from "lucide-react";
import { cn } from "@/lib/utils";

/** True while the Stripe keys in use are test keys, so no real money can move. */
export const paymentsInTestMode = () => (process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? "").startsWith("pk_test");

/**
 * Shown wherever money is mentioned until live Stripe keys are in place. It
 * disappears on its own once they are, so nothing needs removing later.
 */
export function PaymentsTestNotice({ className }: { className?: string }) {
  if (!paymentsInTestMode()) return null;
  return (
    <div role="note" className={cn("flex items-start gap-3 rounded-xl border border-accent/40 bg-accent/10 p-3 text-sm text-ink", className)}>
      <FlaskConical className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
      <p><strong className="font-semibold">Payments are in test mode.</strong> We&apos;re still setting up live payments, so no real money moves yet. Bookings and payouts you see here use Stripe test cards and are for trying things out.</p>
    </div>
  );
}
