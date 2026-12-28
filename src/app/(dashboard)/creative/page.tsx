import { redirect } from "next/navigation";
import { Calendar, Star, Clock, FileText, Landmark, ArrowRight } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Sidebar } from "@/components/layout/sidebar";
import { DASHBOARD_NAV_MUSICIAN } from "@/config";
import { formatMoney } from "@/lib/marketplace-fees";
import { creativeEarnings } from "@/lib/earnings";
import { formatDate } from "@/lib/utils";
import { PaymentChip } from "@/components/dashboard/payment-chip";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import Link from "next/link";
import { ProfileCompletionCard } from "@/components/dashboard/profile-completion-card";
import { getMusicianCompletion } from "@/lib/profile-completion-data";
import { BookingCalendar } from "@/components/calendar/booking-calendar";
import { EmptyState } from "@/components/dashboard/empty-state";
import { HowBookingWorks } from "@/components/dashboard/how-booking-works";
import { ShareProfileCard } from "@/components/dashboard/share-profile-card";
import { ensureShareHandle, profileSharePath, shareUrl } from "@/lib/share-links";

export const metadata = { title: "Overview" };

export default async function MusicianDashboard() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const musician = await prisma.musicianProfile.findUnique({ where: { userId: session.user.id } });
  if (!musician) redirect("/onboarding/role");

  const completion = await getMusicianCompletion(musician.id);
  const shareHandle = await ensureShareHandle(musician);
  const shortProfileUrl = shareUrl(profileSharePath({ id: musician.id, shareHandle }));

  const [
    completedGigsCount,
    pendingApplicationsCount,
    openJobListingsCount,
    confirmedBookings,
    payouts,
    upcomingGigs,
    bookingCount,
    upcomingCount,
  ] = await Promise.all([
    prisma.booking.count({ where: { musicianId: musician.id, status: "completed" } }),
    Promise.all([
      prisma.jobApplication.count({ where: { musicianId: musician.id, status: { in: ["submitted", "shortlisted"] } } }),
      prisma.projectApplication.count({ where: { musicianId: musician.id, status: { in: ["submitted", "shortlisted"] } } }),
    ]).then(([a, b]) => a + b),
    Promise.all([
      prisma.jobListing.count({ where: { status: "published" } }),
      prisma.projectListing.count({ where: { status: "published" } }),
      prisma.artistOpenCall.count({ where: { status: "published", posterId: { not: musician.id } } }),
    ]).then(([a, b, c]) => a + b + c),
    prisma.booking.findMany({
      where: { musicianId: musician.id, status: { in: ["accepted", "completed"] } },
      select: { status: true, fee: true, payoutStatus: true, refundedAmount: true, platformFeeRate: true },
    }),
    prisma.payout.findMany({ where: { musicianId: musician.id }, select: { status: true, amount: true, reversedAmount: true } }),
    prisma.booking.findMany({
      where: { musicianId: musician.id, status: "accepted", eventDate: { gte: new Date() } },
      include: { venue: { select: { venueName: true } } },
      orderBy: { eventDate: "asc" },
      take: 5,
    }),
    prisma.booking.count({ where: { musicianId: musician.id } }),
    prisma.booking.count({ where: { musicianId: musician.id, status: "accepted", eventDate: { gte: new Date() } } }),
  ]);

  const earnings = creativeEarnings(confirmedBookings, payouts);

  const stats = [
    { label: "Completed bookings", value: String(completedGigsCount), icon: Calendar, change: completedGigsCount === 0 ? "None yet" : undefined },
    { label: "Average rating", value: musician.rating > 0 ? musician.rating.toFixed(1) : "None yet", icon: Star, change: musician.reviewCount > 0 ? `${musician.reviewCount} review${musician.reviewCount === 1 ? "" : "s"}` : "Clients review you after a booking" },
    { label: "Coming up", value: String(upcomingCount), icon: Clock, change: upcomingCount === 0 ? "Nothing scheduled" : "Confirmed bookings" },
    { label: "Open applications", value: String(pendingApplicationsCount), icon: FileText, change: pendingApplicationsCount > 0 ? "Waiting for a reply" : openJobListingsCount > 0 ? `${openJobListingsCount} open call${openJobListingsCount === 1 ? "" : "s"} to apply to` : "No open calls right now" },
  ];
  const next = upcomingGigs[0];
  // Money is waiting but Stripe can't send it yet: the most urgent thing on the page.
  const needsPayouts = !musician.stripePayoutsEnabled && earnings.upcoming > 0;

  return (
    <div className="flex min-h-screen section-muted">
      <Sidebar role="musician" navItems={DASHBOARD_NAV_MUSICIAN} />
      <main className="min-w-0 flex-1">
        <div className="px-4 py-8 sm:px-6 lg:px-8">
          <header className="mb-6">
            <h1 className="text-2xl font-bold text-ink">Welcome back, {musician.stageName}</h1>
            <p className="mt-1 text-muted">
              {next
                ? <>Next up: <Link href={`/creative/bookings#${next.id}`} className="font-medium text-ink underline-offset-4 hover:underline">{next.venue.venueName}</Link> on {formatDate(next.eventDate)}, {next.startTime}.</>
                : bookingCount === 0 ? "Here's where your bookings, messages and earnings will show up." : "No bookings coming up right now."}
            </p>
          </header>

          {needsPayouts && (
            <div role="status" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
              <p className="flex items-start gap-2.5 text-sm text-ink">
                <Landmark className="mt-0.5 h-4 w-4 shrink-0 text-amber-800" aria-hidden />
                <span><span className="font-semibold">Set up payouts to receive {formatMoney(earnings.upcoming)}.</span> We can&apos;t send your fees until Stripe has your bank details.</span>
              </p>
              <Button asChild size="sm"><Link href="/creative/payouts">Set up payouts<ArrowRight className="ml-2 h-4 w-4" aria-hidden /></Link></Button>
            </div>
          )}

          {completion && <ProfileCompletionCard summary={completion} />}

          {bookingCount === 0 && <HowBookingWorks viewer="creative" />}

          <div className="mb-8 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {stats.map((stat) => (
              <Card key={stat.label} className="panel-soft"><CardContent className="p-4 sm:p-5"><div className="flex items-center justify-between"><span className="text-sm text-muted">{stat.label}</span><stat.icon className="h-4 w-4 text-wine-500" /></div><div className={`mt-2 font-bold text-ink ${stat.value === "None yet" ? "text-lg" : "text-2xl tabular-nums"}`}>{stat.value}</div>{stat.change && <p className="text-xs text-muted mt-1">{stat.change}</p>}</CardContent></Card>
            ))}
          </div>

          <div className="mb-6">
            <ShareProfileCard url={shortProfileUrl} profilePath={`/artists/${musician.id}`} stageName={musician.stageName} alreadyShared={musician.profileSharedAt !== null} />
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="panel-soft lg:col-span-2">
              <CardHeader className="flex flex-row items-center justify-between"><CardTitle>Upcoming bookings</CardTitle><Button variant="ghost" size="sm" asChild><Link href="/creative/bookings">View all</Link></Button></CardHeader>
              <CardContent>
                {upcomingGigs.length === 0 ? (
                  <EmptyState icon={Calendar} title="No bookings coming up" action={{ href: "/creative/jobs", label: openJobListingsCount > 0 ? `Browse ${openJobListingsCount} open call${openJobListingsCount === 1 ? "" : "s"}` : "Browse open calls" }}>
                    Confirmed bookings appear here with the date, the client and what you&apos;ll be paid.
                  </EmptyState>
                ) : (
                  <div className="space-y-4">
                    {upcomingGigs.map((gig) => (
                      <div key={gig.id} className="flex items-center justify-between rounded-lg border border-line p-4">
                        <div><h4 className="font-medium text-ink">{gig.venue.venueName}</h4><div className="flex items-center gap-3 mt-1 text-sm text-muted"><span className="flex items-center gap-1"><Calendar className="h-3.5 w-3.5" />{formatDate(gig.eventDate)}</span><span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5" />{gig.startTime} – {gig.endTime}</span></div></div>
                        <div className="flex flex-col items-end gap-1 text-right"><span className="font-semibold tabular-nums text-ink">{formatMoney(gig.fee, gig.currency)}</span><PaymentChip booking={{ status: gig.status, paymentStatus: gig.paymentStatus, payoutStatus: gig.payoutStatus, payoutReleaseAt: gig.payoutReleaseAt }} viewer="creative" /></div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            <div className="space-y-6">
              <Card className="panel-soft">
                <CardHeader><CardTitle>Your earnings</CardTitle></CardHeader>
                <CardContent>
                  <dl className="space-y-2 text-sm">
                    <div className="flex justify-between"><dt className="text-muted">Paid out</dt><dd className="font-medium tabular-nums text-ink">{formatMoney(earnings.paidOut)}</dd></div>
                    <div className="flex justify-between"><dt className="text-muted">Booked, not paid out yet</dt><dd className="font-medium tabular-nums text-ink">{formatMoney(earnings.upcoming)}</dd></div>
                    <hr className="border-line" />
                    <div className="flex justify-between"><dt className="font-semibold text-ink">Total</dt><dd className="font-bold tabular-nums text-brand">{formatMoney(earnings.total)}</dd></div>
                  </dl>
                  <p className="mt-3 text-xs text-muted">You receive your full agreed fee. The platform fee and card processing are paid by the client, on top.</p>
                </CardContent>
              </Card>
            </div>
          </div>

          <Card id="calendar" className="panel-soft mt-6 scroll-mt-6">
            <CardHeader>
              <CardTitle>Calendar</CardTitle>
              <p className="text-sm text-muted">Your bookings, project due dates and availability in one view.</p>
            </CardHeader>
            <CardContent><BookingCalendar role="musician" /></CardContent>
          </Card>
        </div>
      </main>
    </div>
  );
}
