import Link from "next/link";
import { redirect } from "next/navigation";
import { Sidebar } from "@/components/layout/sidebar";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StarRating } from "@/components/common/star-rating";
import { DASHBOARD_NAV_MUSICIAN } from "@/config";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatDate } from "@/lib/utils";
import { EmptyState } from "@/components/dashboard/empty-state";

export const metadata = { title: "Reviews" };

export default async function MusicianReviewsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const musician = await prisma.musicianProfile.findUnique({ where: { userId: session.user.id } });
  if (!musician) redirect("/creative");

  const reviews = await prisma.review.findMany({
    where: { musicianId: musician.id },
    include: {
      reviewer: { include: { venueProfile: { select: { venueName: true } } } },
      booking: { select: { id: true, title: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  const avgRating = musician.rating;
  const fiveStarCount = reviews.filter((r) => r.rating === 5).length;

  return (
    <div className="flex min-h-screen bg-sand-100">
      <Sidebar role="musician" navItems={DASHBOARD_NAV_MUSICIAN} />
      <main className="flex-1 px-4 py-8 sm:px-6 lg:px-8">
        <div className="w-full">
          <div className="mb-6">
            <h1 className="text-2xl font-bold text-ink">Reviews</h1>
            <p className="text-muted mt-1">See what clients have said about your work.</p>
          </div>

          <div className="grid gap-4 sm:grid-cols-3 mb-6">
            <Card>
              <CardContent className="p-4 text-center">
                <p className="text-3xl font-bold text-ink">{avgRating.toFixed(1)}</p>
                <StarRating rating={avgRating} size="sm" />
                <p className="text-xs text-muted mt-1">Average rating</p>
              </CardContent>
            </Card>
            <Card><CardContent className="p-4 text-center"><p className="text-3xl font-bold text-ink">{reviews.length}</p><p className="text-xs text-muted">Total reviews</p></CardContent></Card>
            <Card><CardContent className="p-4 text-center"><p className="text-3xl font-bold text-ink">{fiveStarCount}</p><p className="text-xs text-muted">5-star reviews</p></CardContent></Card>
          </div>

          <Card>
            <CardHeader><CardTitle>All reviews</CardTitle></CardHeader>
            <CardContent className="space-y-6">
              {reviews.length === 0 && <EmptyState title="No reviews yet" action={{ href: "/creative/jobs", label: "Find work" }}>After a booking is completed, the client can rate you. Reviews show on your public profile and help you get booked again.</EmptyState>}
              {reviews.map((review) => (
                <div key={review.id} className="border-b border-line pb-4 last:border-0 last:pb-0">
                  <div className="flex items-center justify-between mb-2">
                    <div>
                      <span className="font-medium text-sm text-ink">{review.reviewer.name}</span>
                      {review.reviewer.venueProfile?.venueName && (
                        <span className="text-xs text-muted ml-2">· {review.reviewer.venueProfile.venueName}</span>
                      )}
                    </div>
                    <StarRating rating={review.rating} size="sm" />
                  </div>
                  <p className="mb-1 text-sm text-muted">For <Link href={`/creative/bookings#${review.booking.id}`} className="font-medium text-ink underline-offset-4 hover:underline">{review.booking.title}</Link></p>
                  <p className="text-sm text-muted">{review.comment}</p>
                  <span className="mt-1 block text-xs text-muted">{formatDate(review.createdAt)}</span>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  );
}
