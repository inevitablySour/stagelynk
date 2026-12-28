import { SaveBarProvider } from "@/components/common/save-bar";
import { redirect } from "next/navigation";
import { Sidebar } from "@/components/layout/sidebar";
import { DASHBOARD_NAV_VENUE } from "@/config";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { VenueProfileForm } from "@/components/dashboard/venue-profile-form";
import { EquipmentChecklist } from "@/components/equipment/equipment-checklist";
import { ProfileCompletionCard } from "@/components/dashboard/profile-completion-card";
import { getVenueCompletion } from "@/lib/profile-completion-data";

export const metadata = { title: "Profile" };

export default async function VenueProfilePage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const profile = await prisma.venueProfile.findUnique({
    where: { userId: session.user.id },
    include: { equipmentOfferings: true },
  });
  if (!profile) redirect("/venue");
  const completion = await getVenueCompletion(profile.id);

  return (
    <div className="flex min-h-screen bg-sand-100">
      <Sidebar role="venue" navItems={DASHBOARD_NAV_VENUE} />
      <SaveBarProvider><main className="flex-1 px-4 py-8 pb-32 sm:px-6 lg:px-8">
        <div>
          <h1 className="text-2xl font-bold text-ink">Profile</h1>
          <p className="mt-1 text-muted">What creatives see about you when you book them or post an open call.</p>

          {completion && <div className="mt-6"><ProfileCompletionCard summary={completion} compact /></div>}

          {/* Side by side once there is room for two readable form columns. */}
          <div className="min-[100rem]:grid min-[100rem]:grid-cols-2 min-[100rem]:items-start min-[100rem]:gap-6 min-[100rem]:[&>*]:mt-0">
          <VenueProfileForm
            initial={{
              venueName: profile.venueName,
              description: profile.description,
              location: profile.location,
              capacity: profile.capacity,
              venueType: profile.venueType,
              profileImage: profile.profileImage ?? "",
              bannerImage: profile.bannerImage ?? "",
            }}
          />

          <EquipmentChecklist
            anchorId="equipment"
            title="In-house equipment"
            description="List the equipment you have on-site. Creatives see what's covered and what they need to bring."
            mode="offerings"
            endpoint="/api/venues/me/equipment"
            initial={profile.equipmentOfferings.map((o) => ({ equipmentId: o.equipmentId, quantity: o.quantity, notes: o.notes }))}
          />
          </div>
        </div>
      </main></SaveBarProvider>
    </div>
  );
}
