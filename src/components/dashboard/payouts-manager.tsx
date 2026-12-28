"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Wallet, CheckCircle2, AlertCircle } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatMoney } from "@/lib/marketplace-fees";
import type { PayoutStatus } from "@/types";
import { formatDate } from "@/lib/utils";

interface PayoutRow {
  id: string;
  amount: number;
  currency: string;
  status: PayoutStatus;
  scheduledFor: string | null;
  paidAt: string | null;
  createdAt: string;
  reversedAmount: number;
  booking: { id: string; title: string; client: string } | null;
}

interface UpcomingRow {
  bookingId: string;
  title: string;
  client: string;
  amount: number;
  currency: string;
  eventDate: string;
  releaseAt: string | null;
  holdDays: number | null;
  /** False until the client's card has actually been charged (e.g. a request on hold). */
  charged: boolean;
}

interface PayoutsManagerProps {
  stripeOnboardingComplete: boolean;
  stripePayoutsEnabled: boolean;
  payouts: PayoutRow[];
  upcoming: UpcomingRow[];
  totals: { paidOut: number; upcoming: number; total: number };
}

const STATUS_VARIANT: Record<PayoutStatus, "success" | "secondary" | "destructive" | "outline"> = {
  pending: "secondary",
  scheduled: "outline",
  paid: "success",
  failed: "destructive",
  cancelled: "secondary",
};

const STATUS_LABEL: Record<PayoutStatus, string> = { pending: "Processing", scheduled: "Scheduled", paid: "Paid", failed: "Failed", cancelled: "Cancelled" };

function whenText(u: UpcomingRow) {
  if (!u.charged) return `After the event on ${formatDate(u.eventDate)}, once the client's payment goes through`;
  if (u.releaseAt) return `Expected ${formatDate(u.releaseAt)}`;
  return `After the event on ${formatDate(u.eventDate)}`;
}

function OnboardingBanner() {
  const searchParams = useSearchParams();
  const onboardingComplete = searchParams.get("onboarding") === "complete";
  const error = searchParams.get("error");

  if (onboardingComplete) {
    return (
      <p className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
        <CheckCircle2 className="h-4 w-4" /> Stripe account connected. It may take a few minutes for payouts to be fully enabled.
      </p>
    );
  }

  if (error === "onboarding_failed") {
    return (
      <p className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
        <AlertCircle className="h-4 w-4" /> Something went wrong starting Stripe onboarding. Please try again.
      </p>
    );
  }

  return null;
}

export function PayoutsManager({ stripeOnboardingComplete, stripePayoutsEnabled, payouts, upcoming, totals }: PayoutsManagerProps) {
  return (
    <div className="mt-6 space-y-6">
      <Suspense fallback={null}>
        <OnboardingBanner />
      </Suspense>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-wine-100 text-wine-600">
              <Wallet className="h-4 w-4" />
            </div>
            <div>
              <CardTitle>Payout account</CardTitle>
              <CardDescription>
                Earnings from bookings are paid out to this account after the event date.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {stripePayoutsEnabled ? (
            <p className="flex items-center gap-2 text-sm text-emerald-700">
              <CheckCircle2 className="h-4 w-4" /> Payouts enabled
            </p>
          ) : stripeOnboardingComplete ? (
            <p className="text-sm text-muted">
              Account details submitted. Stripe is finishing verification. This can take a few minutes.
            </p>
          ) : (
            <p className="text-sm text-muted">
              You need to connect a payout account before you can accept paid bookings.
            </p>
          )}
          <Button asChild>
            <a href="/api/stripe/connect/onboard">
              {stripeOnboardingComplete ? "Manage payout account" : "Connect payout account"}
            </a>
          </Button>
        </CardContent>
      </Card>

      <dl className="grid grid-cols-3 gap-3">
        {[["Paid out", totals.paidOut], ["On its way", totals.upcoming], ["Total", totals.total]].map(([label, value]) => (
          <div key={label as string} className="rounded-xl border border-line bg-surface p-4">
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="mt-1 text-lg font-bold tabular-nums text-ink">{formatMoney(value as number)}</dd>
          </div>
        ))}
      </dl>

      <Card>
        <CardHeader>
          <CardTitle>On its way</CardTitle>
          <CardDescription>
            Your full agreed fee, paid 1 to 7 days after each event. New accounts wait longer; it gets shorter as you and your clients complete bookings without problems.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {upcoming.length === 0 ? (
            <p className="text-sm text-muted">Nothing on its way right now. Confirmed bookings show up here until they&apos;re paid out.</p>
          ) : (
            <ul className="space-y-2">
              {upcoming.map((u) => (
                <li key={u.bookingId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line p-3">
                  <div className="min-w-0">
                    <Link href={`/creative/bookings#${u.bookingId}`} className="text-sm font-medium text-ink hover:text-brand hover:underline">{u.title}</Link>
                    <p className="text-xs text-muted">{u.client} · {whenText(u)}{u.charged && (u.holdDays ?? 1) > 1 ? ` (held ${u.holdDays} days while your account is new)` : ""}</p>
                  </div>
                  <span className="text-sm font-semibold tabular-nums text-ink">{formatMoney(u.amount, u.currency)}</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Payout history</CardTitle>
        </CardHeader>
        <CardContent>
          {payouts.length === 0 ? (
            <p className="text-sm text-muted">No payouts yet. Each one appears here when it&apos;s sent to your bank.</p>
          ) : (
            <div className="space-y-2">
              {payouts.map((payout) => (
                <div
                  key={payout.id}
                  className="flex items-center justify-between rounded-lg border border-line p-3"
                >
                  <div>
                    <p className="text-sm font-medium tabular-nums text-ink">
                      {formatMoney(payout.amount - payout.reversedAmount, payout.currency)}
                      {payout.booking && <> · <Link href={`/creative/bookings#${payout.booking.id}`} className="font-normal text-muted hover:text-brand hover:underline">{payout.booking.title}, {payout.booking.client}</Link></>}
                    </p>
                    <p className="text-xs text-muted">
                      {payout.paidAt
                        ? `Paid ${formatDate(payout.paidAt)}`
                        : payout.scheduledFor
                          ? `Scheduled for ${formatDate(payout.scheduledFor)}`
                          : `Created ${formatDate(payout.createdAt)}`}
                    </p>
                  </div>
                  <Badge variant={STATUS_VARIANT[payout.status]}>{STATUS_LABEL[payout.status]}</Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
