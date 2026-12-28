import { redirect } from "next/navigation";
import { Sidebar } from "@/components/layout/sidebar";
import { DASHBOARD_NAV_MUSICIAN } from "@/config";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { MusicianJobsBrowser } from "@/components/dashboard/musician-jobs-browser";
import { listOpenCalls } from "@/lib/open-calls";
import { listArtistCalls } from "@/lib/artist-calls";

export const metadata = { title: "Open calls" };

export default async function MusicianJobsPage({ searchParams }: { searchParams: Promise<{ apply?: string }> }) {
  const { apply } = await searchParams;
  const session = await auth();
  if (!session?.user) redirect("/login");

  const musician = await prisma.musicianProfile.findUnique({ where: { userId: session.user.id } });
  if (!musician) redirect("/musician");

  const [jobs, artistCalls, artistCallApplications, applications] = await Promise.all([
    listOpenCalls({}, musician.id),
    listArtistCalls({}, musician.id),
    prisma.artistOpenCallApplication.findMany({ where: { applicantId: musician.id }, select: { callId: true } }),
    prisma.jobApplication.findMany({
      where: { musicianId: musician.id },
      select: { jobListingId: true },
    }),
  ]);


  return (
    <div className="flex min-h-screen bg-sand-100">
      <Sidebar role="musician" navItems={DASHBOARD_NAV_MUSICIAN} />
      <main className="flex-1 px-4 py-8 sm:px-6 lg:px-8">
        <div className="w-full">
          <div className="mb-6">
            <h1 className="text-2xl font-bold text-ink">Open calls</h1>
            <p className="text-muted mt-1">Work posted by clients and by other creatives.</p>
          </div>

          <MusicianJobsBrowser jobs={jobs} appliedJobIds={applications.map((a) => a.jobListingId)} quotedFee={musician.performanceFee} artistCalls={artistCalls} appliedArtistCallIds={artistCallApplications.map((a) => a.callId)} initialApplyId={typeof apply === "string" ? apply : undefined} />
        </div>
      </main>
    </div>
  );
}
