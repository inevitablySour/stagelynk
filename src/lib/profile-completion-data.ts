import { prisma } from "@/lib/db";
import { musicianCompletion, venueCompletion, type CompletionSummary } from "@/lib/profile-completion";

export async function getMusicianCompletion(musicianId: string): Promise<CompletionSummary | null> {
  const m = await prisma.musicianProfile.findUnique({
    where: { id: musicianId },
    select: {
      location: true, bio: true, profileImage: true, socialLinks: true, performanceFee: true, hourlyFee: true, dayFee: true,
      _count: { select: { categoryPicks: true, genrePicks: true, albums: true, equipmentNeeds: true } },
    },
  });
  if (!m) return null;
  return musicianCompletion({
    location: m.location, bio: m.bio, profileImage: m.profileImage,
    categoryCount: m._count.categoryPicks, genreCount: m._count.genrePicks,
    socialLinks: (m.socialLinks ?? {}) as Record<string, string | undefined>, albumCount: m._count.albums,
    performanceFee: m.performanceFee, hourlyFee: m.hourlyFee, dayFee: m.dayFee, riderCount: m._count.equipmentNeeds,
  });
}

export async function getVenueCompletion(venueId: string): Promise<CompletionSummary | null> {
  const v = await prisma.venueProfile.findUnique({
    where: { id: venueId },
    select: { description: true, location: true, capacity: true, venueType: true, stripeCustomerId: true, _count: { select: { equipmentOfferings: true, jobListings: true } } },
  });
  if (!v) return null;
  return venueCompletion({
    description: v.description, location: v.location, capacity: v.capacity, venueType: v.venueType,
    equipmentCount: v._count.equipmentOfferings, hasPaymentMethod: Boolean(v.stripeCustomerId), listingCount: v._count.jobListings,
  });
}
