import { redirect } from "next/navigation";
import { Sidebar } from "@/components/layout/sidebar";
import { DASHBOARD_NAV_MUSICIAN } from "@/config";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { endorsementDashboard } from "@/lib/endorsements";
import { EndorsementsManager } from "@/components/endorsements/endorsements-manager";

export const metadata = { title: "Endorsements" };

export default async function MusicianEndorsementsPage({ searchParams }: { searchParams: Promise<{ work?: string }> }) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const musician = await prisma.musicianProfile.findUnique({ where: { userId: session.user.id }, select: { id: true } });
  if (!musician) redirect("/musician");
  const { invites, endorsements, works } = await endorsementDashboard(musician.id);
  const { work } = await searchParams;
  return (
    <div className="flex min-h-screen bg-sand-100">
      <Sidebar role="musician" navItems={DASHBOARD_NAV_MUSICIAN} />
      <main className="flex-1 px-4 py-8 sm:px-6 lg:px-8">
        <div className="max-w-5xl">
          <h1 className="text-2xl font-bold text-ink">Endorsements</h1>
          <p className="mb-6 mt-1 text-muted">Build your reputation with words from people you&apos;ve worked with, about you or about one piece of your work.</p>
          <EndorsementsManager invites={invites} endorsements={endorsements} works={works} initialWorkId={works.some((w) => w.id === work) ? work : undefined} />
        </div>
      </main>
    </div>
  );
}
