import { PaymentsTestNotice } from "@/components/common/payments-test-notice";
import { redirect } from "next/navigation";
import { Sidebar } from "@/components/layout/sidebar";
import { DASHBOARD_NAV_MUSICIAN } from "@/config";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { PayoutsManager } from "@/components/dashboard/payouts-manager";
import { creativeEarnings, isAwaitingPayout, owedForBooking } from "@/lib/earnings";

export const metadata = { title: "Payouts" };

export default async function PayoutsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const musician = await prisma.musicianProfile.findUnique({ where: { userId: session.user.id } });
  if (!musician) redirect("/musician");

  const [payouts, confirmed] = await Promise.all([
    prisma.payout.findMany({
      where: { musicianId: musician.id },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: { transaction: { select: { booking: { select: { id: true, title: true, venue: { select: { venueName: true } } } } } } },
    }),
    prisma.booking.findMany({
      where: { musicianId: musician.id, status: { in: ["accepted", "completed"] } },
      orderBy: { eventDate: "asc" },
      select: { id: true, title: true, status: true, fee: true, currency: true, eventDate: true, payoutStatus: true, payoutReleaseAt: true, payoutHoldDays: true, refundedAmount: true, platformFeeRate: true, paymentStatus: true, venue: { select: { venueName: true } } },
    }),
  ]);
  const earnings = creativeEarnings(confirmed, payouts);
  const upcoming = confirmed.filter(isAwaitingPayout);

  return (
    <div className="flex min-h-screen bg-sand-100">
      <Sidebar role="musician" navItems={DASHBOARD_NAV_MUSICIAN} />
      <main className="flex-1 px-4 py-8 sm:px-6 lg:px-8">
        <div className="max-w-5xl">
          <h1 className="text-2xl font-bold text-ink">Payouts</h1>
          <p className="mt-1 text-muted">What you&apos;ve been paid, what&apos;s on its way, and where it goes.</p>
          <PaymentsTestNotice className="mt-4" />

          <PayoutsManager
            stripeOnboardingComplete={musician.stripeOnboardingComplete}
            stripePayoutsEnabled={musician.stripePayoutsEnabled}
            totals={earnings}
            upcoming={upcoming.map((b) => ({
              bookingId: b.id,
              title: b.title,
              client: b.venue.venueName,
              amount: owedForBooking(b),
              currency: b.currency,
              eventDate: b.eventDate.toISOString(),
              releaseAt: b.payoutReleaseAt?.toISOString() ?? null,
              holdDays: b.payoutHoldDays,
              charged: b.paymentStatus === "paid" || b.paymentStatus === "partially_refunded",
            }))}
            payouts={payouts.map((p) => ({
              id: p.id,
              amount: p.amount,
              currency: p.currency,
              status: p.status,
              scheduledFor: p.scheduledFor?.toISOString() ?? null,
              paidAt: p.paidAt?.toISOString() ?? null,
              createdAt: p.createdAt.toISOString(),
              reversedAmount: p.reversedAmount,
              booking: p.transaction.booking ? { id: p.transaction.booking.id, title: p.transaction.booking.title, client: p.transaction.booking.venue.venueName } : null,
            }))}
          />
        </div>
      </main>
    </div>
  );
}
