import { redirect } from "next/navigation";
import { Sidebar } from "@/components/layout/sidebar";
import { DASHBOARD_NAV_MUSICIAN } from "@/config";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { SaveBarProvider } from "@/components/common/save-bar";
import { PortfolioWorksForm } from "@/components/dashboard/portfolio-works-form";
import { DiscographyManager } from "@/components/dashboard/discography-manager";
import { PrivateFilesForm } from "@/components/dashboard/private-files-form";

export const metadata = { title: "Portfolio" };

export default async function DiscographyManagerPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const musician = await prisma.musicianProfile.findUnique({ where: { userId: session.user.id } });
  if (!musician) redirect("/musician");

  const albums = await prisma.album.findMany({
    where: { musicianId: musician.id },
    include: { tracks: { orderBy: { trackNumber: "asc" } } },
    orderBy: { createdAt: "desc" },
  });

  const works = await prisma.portfolioWork.findMany({ where: { musicianId: musician.id }, orderBy: { position: "asc" } });
  const privateFiles = await prisma.privateFile.findMany({ where: { musicianId: musician.id }, orderBy: { position: "asc" }, select: { id: true, title: true, description: true, url: true } });

  return (
    <div className="flex min-h-screen bg-sand-100">
      <Sidebar role="musician" navItems={DASHBOARD_NAV_MUSICIAN} />
      <SaveBarProvider><main className="flex-1 px-4 py-8 pb-32 sm:px-6 lg:px-8">
        <div className="w-full">
          <h1 className="text-2xl font-bold text-ink">Portfolio</h1>
          <p className="mt-1 text-muted">Add and arrange your portfolio works, keep private files for people you work with, connect Spotify, or add your own releases with cover art and audio.</p>

          <PortfolioWorksForm initial={works.map((w) => ({ id: w.id, url: w.url, title: w.title, description: w.description, year: w.year ? String(w.year) : "", role: w.role, featured: w.featured, genreSlugs: w.genreSlugs, formatSlugs: w.formatSlugs }))} />

          <PrivateFilesForm initial={privateFiles} />

          <DiscographyManager
            albums={albums.map((a) => ({
              id: a.id,
              title: a.title,
              source: a.source,
              genreSlugs: a.genreSlugs,
              tracks: a.tracks.map((t) => ({ id: t.id, title: t.title, genreSlugs: t.genreSlugs })),
            }))}
          />
        </div>
      </main></SaveBarProvider>
    </div>
  );
}
