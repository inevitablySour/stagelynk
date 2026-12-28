import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/authorization";
import { prisma } from "@/lib/db";
import { Navbar } from "@/components/layout/navbar";

export default async function VenueLayout({ children }: { children: React.ReactNode }) {
  const session = await requireAuth({ roles: ["venue", "admin"] });

  const profile = await prisma.venueProfile.findUnique({
    where: { userId: session.user.id },
    select: { id: true },
  });

  if (!profile) redirect("/onboarding/role");

  // The site's top bar stays on every dashboard page; the dashboard menu sits below it.
  return (
    <div className="dashboard-shell">
      <Navbar fullWidth />
      {children}
    </div>
  );
}
