import { SaveBarProvider } from "@/components/common/save-bar";
import { redirect } from "next/navigation";
import { Sidebar } from "@/components/layout/sidebar";
import { DASHBOARD_NAV_MUSICIAN } from "@/config";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { MusicianProfileForm } from "@/components/dashboard/musician-profile-form";
import { MusicianSocialForm } from "@/components/dashboard/musician-social-form";
import { EquipmentChecklist } from "@/components/equipment/equipment-checklist";
import { CredentialsManager } from "@/components/dashboard/credentials-manager";
import { AvailabilityManager } from "@/components/dashboard/availability-manager";
import { ArtistDiscoveryDetailsForm } from "@/components/dashboard/artist-discovery-details-form";
import type { SocialLinks } from "@/types";
import { ProfileCompletionCard } from "@/components/dashboard/profile-completion-card";
import { getMusicianCompletion } from "@/lib/profile-completion-data";
import { serializeMusicianProfile } from "@/lib/serializers";
import { ProfileCardPreview, ProfilePreviewProvider } from "@/components/dashboard/profile-card-preview";

// In page order. Each id is on its section's card.
const PROFILE_SECTIONS = [
  ["discovery", "What you do"], ["profile-details", "Details"], ["links", "Links"], ["gear", "Gear"],
  ["credentials", "Credentials"], ["availability", "Availability"], ["rider", "Rider"],
] as const;

export const metadata = { title: "Profile" };

export default async function MusicianProfilePage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const profile = await prisma.musicianProfile.findUnique({
    where: { userId: session.user.id },
    include: {
      mainGenreGroup: true,
      genrePicks: { include: { subtype: true } },
      categoryPicks: { include: { subtype: { include: { group: true } }, instrumentType: true } },
      services: { include: { service: true } },
      equipmentNeeds: true,
      equipmentOwned: true,
      credentials: true,
      availabilitySlots: true,
      albums: { include: { tracks: true } },
    },
  });

  if (!profile) redirect("/creative");
  const completion = await getMusicianCompletion(profile.id);

  return (
    <div className="flex min-h-screen bg-sand-100">
      <Sidebar role="musician" navItems={DASHBOARD_NAV_MUSICIAN} />
      <SaveBarProvider><main className="flex-1 px-4 py-8 pb-32 sm:px-6 lg:px-8">
        <ProfilePreviewProvider saved={serializeMusicianProfile(profile)}>
        <div className="min-[88rem]:grid min-[88rem]:grid-cols-[minmax(0,1fr)_22rem] wide:grid-cols-[minmax(0,1fr)_24rem] min-[88rem]:gap-8">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-ink">Profile</h1>
          <p className="mt-1 text-muted">Manage how clients see you in search and on your public profile.</p>

          {completion && <div className="mt-6"><ProfileCompletionCard summary={completion} compact /></div>}

          <details className="group mt-6 rounded-xl border border-line bg-surface min-[88rem]:hidden">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-medium text-ink pointer-coarse:py-4 [&::-webkit-details-marker]:hidden">
              Preview your card in search
              <span aria-hidden className="text-muted transition-transform group-open:rotate-180">▾</span>
            </summary>
            <div className="border-t border-line p-4">
              <p className="mb-3 text-xs text-muted">Updates as you type. Clients see it after you save.</p>
              <div className="max-w-sm"><ProfileCardPreview /></div>
            </div>
          </details>

          <nav aria-label="Profile sections" className="sticky top-28 z-20 -mx-4 mt-6 overflow-x-auto border-b border-line bg-sand-100/95 px-4 py-2 backdrop-blur [scrollbar-width:none] sm:-mx-6 sm:px-6 lg:top-16 lg:mx-0 lg:rounded-xl lg:border lg:px-2">
            <ul className="flex gap-1 whitespace-nowrap text-sm">
              {PROFILE_SECTIONS.map(([id, label]) => (
                <li key={id} className="shrink-0"><a href={`#${id}`} className="inline-block rounded-lg px-3 py-1.5 font-medium text-muted hover:bg-surface-strong hover:text-ink">{label}</a></li>
              ))}
            </ul>
          </nav>

          <div className="profile-sections">
          <ArtistDiscoveryDetailsForm initial={{
            categoryPicks: profile.categoryPicks.map((p) => ({ subtypeSlug: p.subtype.slug, instrumentTypeSlug: p.instrumentType?.slug })),
            influences: profile.influences,
            favorites: profile.favorites, performanceFee: profile.performanceFee, hourlyFee: profile.hourlyFee,
            dayFee: profile.dayFee, profileImage: profile.profileImage, bannerImage: profile.bannerImage,
          }} />

          <MusicianProfileForm
            initial={{
              stageName: profile.stageName,
              bio: profile.bio,
              location: profile.location,
              experienceYears: profile.experienceYears,
              mainGenreGroupSlug: profile.mainGenreGroup?.slug ?? null,
              genreSubtypeSlugs: profile.genrePicks.map((p) => p.subtype.slug),
              genreCustomLabel: profile.genrePicks.find((p) => p.customLabel)?.customLabel ?? null,
              serviceSlugs: profile.services.map((ms) => ms.service.slug),
              instruments: profile.instruments,
            }}
          />

          <MusicianSocialForm initial={(profile.socialLinks as SocialLinks) ?? {}} categoryGroupSlugs={[...new Set(profile.categoryPicks.map((p) => p.subtype.group.slug))]} />
          <EquipmentChecklist
            anchorId="gear"
            title="Gear & tools I bring"
            description="Your own equipment and the software you work in. Clients and collaborators see this on your profile, separate from what you need a venue to provide."
            mode="offerings"
            endpoint="/api/musicians/me/equipment-owned"
            initial={profile.equipmentOwned.map((o) => ({ equipmentId: o.equipmentId, quantity: o.quantity, notes: o.notes }))}
          />

          <CredentialsManager
            initial={profile.credentials.map((c) => ({ id: c.id, type: c.type, title: c.title, issuer: c.issuer, year: c.year ?? undefined }))}
          />

          <AvailabilityManager
            initial={profile.availabilitySlots.map((s) => ({ id: s.id, startDate: s.startDate.toISOString(), endDate: s.endDate.toISOString() }))}
          />

          <EquipmentChecklist
            anchorId="rider"
            title="Technical rider (what you need)"
            description="List the equipment or space you need the venue or client to provide, for a live show, a recording session or a shoot. They'll see a gap alert if they can't fully cover it."
            mode="needs"
            endpoint="/api/musicians/me/equipment"
            initial={profile.equipmentNeeds.map((n) => ({ equipmentId: n.equipmentId, quantity: n.quantity, notes: n.notes }))}
          />
          </div>
        </div>
        <aside aria-label="Card preview" className="hidden min-[88rem]:block">
          <div className="sticky top-20 space-y-3">
            <div>
              <h2 className="text-sm font-semibold text-ink">Your card in search</h2>
              <p className="mt-0.5 text-xs text-muted">Updates as you type. Clients see it after you save.</p>
            </div>
            <ProfileCardPreview />
          </div>
        </aside>
        </div>
        </ProfilePreviewProvider>
      </main></SaveBarProvider>
    </div>
  );
}
