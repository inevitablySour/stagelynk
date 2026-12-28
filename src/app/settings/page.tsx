import { redirect } from "next/navigation";
import { Navbar } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { SettingsSections } from "@/components/settings/settings-sections";
import { Sidebar } from "@/components/layout/sidebar";
import { DASHBOARD_NAV_MUSICIAN, DASHBOARD_NAV_VENUE } from "@/config";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const [user, linkedAccounts] = await Promise.all([
    prisma.user.findUnique({ where: { id: session.user.id }, select: { name: true, email: true, passwordHash: true } }),
    prisma.account.findMany({
      where: { userId: session.user.id, provider: { in: ["github", "google"] } },
      select: { provider: true },
    }),
  ]);
  const linkedProviders = new Set(linkedAccounts.map((a) => a.provider));

  let location = "";
  if (session.user.role === "musician") {
    location = (await prisma.musicianProfile.findUnique({ where: { userId: session.user.id }, select: { location: true } }))?.location ?? "";
  } else if (session.user.role === "venue") {
    location = (await prisma.venueProfile.findUnique({ where: { userId: session.user.id }, select: { location: true } }))?.location ?? "";
  }

  const sections = (
    <>
      <h1 className="mb-8 text-2xl font-bold text-ink">Settings</h1>
      <SettingsSections
            isGithubLinked={linkedProviders.has("github")}
            isGoogleLinked={linkedProviders.has("google")}
            name={user?.name ?? ""}
            email={user?.email ?? ""}
            location={location}
        hasPassword={Boolean(user?.passwordHash)}
        profileHref={session.user.role === "venue" ? "/venue/profile#venue-details" : session.user.role === "musician" ? "/creative/profile#profile-details" : undefined}
      />
    </>
  );

  // Creatives and clients get Settings inside their dashboard, with its menu.
  const role = session.user.role;
  if (role === "musician" || role === "venue") {
    return (
      <div className="dashboard-shell">
        <Navbar fullWidth />
        <div className="flex min-h-screen bg-sand-100">
          <Sidebar role={role} navItems={role === "venue" ? DASHBOARD_NAV_VENUE : DASHBOARD_NAV_MUSICIAN} />
          <main className="min-w-0 flex-1 px-4 py-8 sm:px-6 lg:px-8">
            <div className="max-w-5xl">{sections}</div>
          </main>
        </div>
      </div>
    );
  }

  return (
    <>
      <Navbar />
      <main className="flex-1 bg-sand-100">
        <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 lg:px-8">{sections}</div>
      </main>
      <Footer />
    </>
  );
}
