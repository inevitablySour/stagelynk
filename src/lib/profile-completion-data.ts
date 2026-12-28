import { prisma } from "@/lib/db";
import { stripe } from "@/lib/stripe";
import { musicianCompletion, venueCompletion, type CompletionSummary } from "@/lib/profile-completion";

export async function getMusicianCompletion(musicianId: string): Promise<CompletionSummary | null> {
  const m = await prisma.musicianProfile.findUnique({
    where: { id: musicianId },
    select: {
      location: true, bio: true, profileImage: true, socialLinks: true, performanceFee: true, hourlyFee: true, dayFee: true, stripePayoutsEnabled: true, profileSharedAt: true,
      _count: { select: { categoryPicks: true, genrePicks: true, albums: true, equipmentNeeds: true } },
      categoryPicks: { select: { subtype: { select: { group: { select: { slug: true } } } } } },
    },
  });
  if (!m) return null;
  return musicianCompletion({
    location: m.location, bio: m.bio, profileImage: m.profileImage,
    categoryCount: m._count.categoryPicks, genreCount: m._count.genrePicks,
    // Genre only applies to music and audio roles; with no roles picked yet, keep asking.
    usesGenre: m.categoryPicks.length === 0 || m.categoryPicks.some((p) => p.subtype.group.slug === "music-audio-production"),
    socialLinks: (m.socialLinks ?? {}) as Record<string, string | undefined>, albumCount: m._count.albums,
    performanceFee: m.performanceFee, hourlyFee: m.hourlyFee, dayFee: m.dayFee, riderCount: m._count.equipmentNeeds,
    payoutsReady: m.stripePayoutsEnabled,
    profileShared: m.profileSharedAt !== null,
  });
}

export async function getVenueCompletion(venueId: string): Promise<CompletionSummary | null> {
  const v = await prisma.venueProfile.findUnique({
    where: { id: venueId },
    select: { description: true, location: true, capacity: true, venueType: true, stripeCustomerId: true, _count: { select: { equipmentOfferings: true, jobListings: true } } },
  });
  if (!v) return null;
  const hasPaymentMethod = await hasSavedCard(v.stripeCustomerId);
  return venueCompletion({
    description: v.description, location: v.location, capacity: v.capacity, venueType: v.venueType,
    equipmentCount: v._count.equipmentOfferings, hasPaymentMethod, listingCount: v._count.jobListings,
  });
}

/**
 * Whether a card is actually saved. The Stripe customer is created as soon as the
 * card form opens, so its existence alone doesn't mean a card was added.
 */
async function hasSavedCard(customerId: string | null): Promise<boolean> {
  if (!customerId) return false;
  try {
    const cards = await stripe.paymentMethods.list({ customer: customerId, type: "card", limit: 1 });
    return cards.data.length > 0;
  } catch (error) {
    // Stripe unreachable: don't nag about a card the client may well have.
    console.error("Could not check saved cards for the profile checklist", error instanceof Error ? error.message : error);
    return true;
  }
}
