import { redirect } from "next/navigation";
import Link from "next/link";
import { Sidebar } from "@/components/layout/sidebar";
import { Button } from "@/components/ui/button";
import { DASHBOARD_NAV_MUSICIAN } from "@/config";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { MatchSuggestions } from "@/components/p2p/match-suggestions";
import { MatchesList, type MatchRow } from "@/components/p2p/matches-list";

export const metadata = { title: "Collaborate" };

export default async function P2PDiscoverPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const musician = await prisma.musicianProfile.findUnique({ where: { userId: session.user.id } });
  if (!musician) redirect("/onboarding/role");

  const matches = await prisma.p2PMatch.findMany({
    where: { OR: [{ musicianAId: musician.id }, { musicianBId: musician.id }] },
    include: {
      musicianA: { select: { id: true, stageName: true, profileImage: true, categoryPicks: { include: { subtype: true, instrumentType: true } } } },
      musicianB: { select: { id: true, stageName: true, profileImage: true, categoryPicks: { include: { subtype: true, instrumentType: true } } } },
    },
    orderBy: { updatedAt: "desc" },
  });

  const matchRows: MatchRow[] = matches.map((m) => {
    const other = m.musicianAId === musician.id ? m.musicianB : m.musicianA;
    return {
      id: m.id,
      status: m.status,
      otherMusician: { id: other.id, stageName: other.stageName, profileImage: other.profileImage },
      roles: [...new Set(other.categoryPicks.map((pick) => pick.instrumentType?.name ?? pick.subtype.name))],
      isInitiator: m.initiatedBy === musician.id,
      conversationId: m.conversationId,
    };
  });

  return (
    <div className="flex min-h-screen bg-sand-100">
      <Sidebar role="musician" navItems={DASHBOARD_NAV_MUSICIAN} />
      <main className="min-w-0 flex-1">
        <div className="px-4 py-8 sm:px-6 lg:px-8">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold text-ink">Collaborate</h1>
              <p className="mt-1 text-muted">Find other creatives to work with directly. Paid collaborations carry a lower platform fee than bookings, and 50/50 splits are free.</p>
            </div>
            <Button variant="outline" size="sm" asChild>
              <Link href="/creative/p2p/questionnaire">Collaboration questionnaire</Link>
            </Button>
          </div>

          <section className="mb-10">
            <h2 className="mb-4 text-lg font-semibold text-ink">Suggestions</h2>
            <MatchSuggestions />
          </section>

          <section>
            <h2 className="mb-4 text-lg font-semibold text-ink">Your matches</h2>
            <MatchesList matches={matchRows} />
          </section>
        </div>
      </main>
    </div>
  );
}
