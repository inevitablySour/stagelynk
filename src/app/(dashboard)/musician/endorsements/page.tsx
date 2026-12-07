import { redirect } from "next/navigation";
import { Sidebar } from "@/components/layout/sidebar";
import { DASHBOARD_NAV_MUSICIAN } from "@/config";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { siteUrl } from "@/lib/site-url";
import { EndorsementsManager } from "@/components/endorsements/endorsements-manager";

export default async function MusicianEndorsementsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const musician = await prisma.musicianProfile.findUnique({ where: { userId: session.user.id }, select: { id: true } });
  if (!musician) redirect("/musician");
  const [invites, endorsements] = await Promise.all([
    prisma.endorsementInvite.findMany({ where: { musicianId: musician.id }, orderBy: { createdAt: "desc" }, include: { _count: { select: { endorsements: true } } } }),
    prisma.endorsement.findMany({ where: { musicianId: musician.id }, orderBy: { createdAt: "desc" } }),
  ]);
  return (
    <div className="flex min-h-screen bg-sand-100">
      <Sidebar role="musician" navItems={DASHBOARD_NAV_MUSICIAN} />
      <main className="flex-1 px-4 py-8 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-3xl">
          <h1 className="text-2xl font-bold text-stone-900">Endorsements</h1>
          <p className="mb-6 mt-1 text-stone-500">Build your reputation with words from people you&apos;ve worked with.</p>
          <EndorsementsManager
            invites={invites.map((i) => ({ id: i.id, label: i.label, audience: i.audience, url: siteUrl(`/endorse/${i.token}`), expiresAt: i.expiresAt.toISOString(), revoked: Boolean(i.revokedAt), count: i._count.endorsements }))}
            endorsements={endorsements.map((e) => ({ id: e.id, name: e.endorserName, email: e.endorserEmail, role: e.endorserRole, relationship: e.relationship, message: e.message, status: e.status, verified: e.endorserUserId !== null, workedTogether: e.workedTogether, createdAt: e.createdAt.toISOString() }))}
          />
        </div>
      </main>
    </div>
  );
}
