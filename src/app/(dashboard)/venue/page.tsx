import { redirect } from "next/navigation";
import { Calendar, Star, Search, Briefcase, Clock } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sidebar } from "@/components/layout/sidebar";
import { DASHBOARD_NAV_VENUE } from "@/config";
import { formatMoney } from "@/lib/marketplace-fees";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import type { BookingStatus } from "@/types";
import Link from "next/link";
import { ProfileCompletionCard } from "@/components/dashboard/profile-completion-card";
import { getVenueCompletion } from "@/lib/profile-completion-data";
import { BookingCalendar } from "@/components/calendar/booking-calendar";
import { formatDate } from "@/lib/utils";
import { clientSpend } from "@/lib/client-spend";
import { PaymentChip } from "@/components/dashboard/payment-chip";
import { BOOKING_STATUS_LABEL } from "@/lib/booking-status";
import { EmptyState } from "@/components/dashboard/empty-state";
import { HowBookingWorks } from "@/components/dashboard/how-booking-works";

export const metadata = { title: "Overview" };

const BOOKING_BADGE_VARIANT: Record<BookingStatus, "success" | "warning" | "secondary" | "destructive"> = {
  pending: "warning",
  accepted: "success",
  declined: "destructive",
  completed: "success",
  cancelled: "secondary",
};

export default async function VenueDashboard() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const venue = await prisma.venueProfile.findUnique({ where: { userId: session.user.id } });
  if (!venue) redirect("/onboarding/role");

  const completion = await getVenueCompletion(venue.id);

  const [
    waitingCount,
    upcomingCount,
    openJobListingsCount,
    reviewsGivenCount,
    spend,
    recentBookings,
    next,
  ] = await Promise.all([
    prisma.booking.count({ where: { venueId: venue.id, status: "pending" } }),
    prisma.booking.count({ where: { venueId: venue.id, status: "accepted", eventDate: { gte: new Date() } } }),
    prisma.jobListing.count({ where: { venueId: venue.id, status: "published" } }),
    prisma.review.count({ where: { reviewerId: session.user.id } }),
    clientSpend(venue.id),
    prisma.booking.findMany({
      where: { venueId: venue.id },
      include: { musician: { select: { stageName: true } } },
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
    prisma.booking.findFirst({
      where: { venueId: venue.id, status: "accepted", eventDate: { gte: new Date() } },
      select: { id: true, eventDate: true, startTime: true, musician: { select: { stageName: true } } },
      orderBy: { eventDate: "asc" },
    }),
  ]);
  const hasBookings = recentBookings.length > 0;


  const stats = [
    { label: "Waiting for a reply", value: String(waitingCount), icon: Clock, change: "Requests you've sent" },
    { label: "Coming up", value: String(upcomingCount), icon: Calendar, change: "Confirmed bookings" },
    { label: "Open calls", value: String(openJobListingsCount), icon: Briefcase, change: openJobListingsCount === 0 ? "Post one to get applicants" : "Taking applications" },
    { label: "Reviews given", value: String(reviewsGivenCount), icon: Star, change: "Of creatives you've booked" },
  ];

  return (
    <div className="flex min-h-screen section-muted">
      <Sidebar role="venue" navItems={DASHBOARD_NAV_VENUE} />
      <main className="min-w-0 flex-1">
        <div className="px-4 py-8 sm:px-6 lg:px-8">
          <header className="mb-6">
            <h1 className="text-2xl font-bold text-ink">Welcome back, {venue.venueName}</h1>
            <p className="mt-1 text-muted">
              {next
                ? <>Next up: <Link href={`/venue/bookings#${next.id}`} className="font-medium text-ink underline-offset-4 hover:underline">{next.musician.stageName}</Link> on {formatDate(next.eventDate)}, {next.startTime}.</>
                : hasBookings ? "No bookings coming up right now." : "Here's where your bookings, open calls and spending will show up."}
            </p>
          </header>

          {completion && <ProfileCompletionCard summary={completion} />}

          {!hasBookings && <HowBookingWorks viewer="client" />}

          <div className="mb-8 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {stats.map((stat) => (<Card key={stat.label} className="panel-soft"><CardContent className="p-4 sm:p-5"><div className="flex items-center justify-between"><span className="text-sm text-muted">{stat.label}</span><stat.icon className="h-4 w-4 text-wine-500" /></div><div className="mt-2 text-2xl font-bold tabular-nums text-ink">{stat.value}</div><p className="text-xs text-muted mt-1">{stat.change}</p></CardContent></Card>))}
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="panel-soft lg:col-span-2">
              <CardHeader className="flex flex-row items-center justify-between"><CardTitle>Recent bookings</CardTitle><Button variant="ghost" size="sm" asChild><Link href="/venue/bookings">View all</Link></Button></CardHeader>
              <CardContent>
                {recentBookings.length === 0 ? (
                  <EmptyState icon={Search} title="No bookings yet" action={{ href: "/venue/search", label: "Find talent" }}>
                    Find a creative and send a request, or post an open call and let them come to you.
                  </EmptyState>
                ) : (
                  <div className="space-y-3">
                    {recentBookings.map((b) => (
                      <div key={b.id} className="flex items-center justify-between rounded-lg border border-line p-3">
                        <div><h4 className="font-medium text-ink">{b.musician.stageName}</h4><div className="flex items-center gap-2 mt-1 text-xs text-muted"><Calendar className="h-3 w-3" />{formatDate(b.eventDate)}</div></div>
                        <div className="flex flex-col items-end gap-1"><span className="flex items-center gap-2"><span className="font-semibold tabular-nums text-ink">{formatMoney(b.totalChargeAmount || b.fee, b.currency)}</span><Badge variant={BOOKING_BADGE_VARIANT[b.status]}>{BOOKING_STATUS_LABEL[b.status]}</Badge></span><PaymentChip booking={{ status: b.status, paymentStatus: b.paymentStatus, payoutStatus: b.payoutStatus, payoutReleaseAt: b.payoutReleaseAt }} viewer="client" /></div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            <div className="space-y-6">
              <Card className="panel-soft">
                <CardHeader><CardTitle>What you&apos;ve spent</CardTitle></CardHeader>
                <CardContent>
                  <dl className="space-y-2 text-sm">
                    <div className="flex justify-between"><dt className="text-muted">Paid to creatives</dt><dd className="font-medium tabular-nums">{formatMoney(spend.toCreatives)}</dd></div>
                    <div className="flex justify-between"><dt className="text-muted">Platform fee and card processing</dt><dd className="tabular-nums text-muted">{formatMoney(spend.fees)}</dd></div>
                    {spend.refunded > 0 && <div className="flex justify-between"><dt className="text-muted">Refunded to you</dt><dd className="tabular-nums text-muted">−{formatMoney(spend.refunded)}</dd></div>}
                    <hr className="border-line" />
                    <div className="flex justify-between"><dt className="font-semibold text-ink">Total spent</dt><dd className="font-bold tabular-nums text-ink">{formatMoney(spend.net)}</dd></div>
                  </dl>
                </CardContent>
              </Card>
            </div>
          </div>

          <Card id="calendar" className="panel-soft mt-6 scroll-mt-6">
            <CardHeader>
              <CardTitle>Calendar</CardTitle>
              <p className="text-sm text-muted">Your bookings, project due dates and availability in one view.</p>
            </CardHeader>
            <CardContent><BookingCalendar role="venue" /></CardContent>
          </Card>
        </div>
      </main>
    </div>
  );
}
