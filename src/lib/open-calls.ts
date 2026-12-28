import { prisma } from "@/lib/db";
import { callSharePath } from "@/lib/share-links";
import { siteUrl } from "@/lib/site-url";
import { isCallOpen } from "@/lib/open-call-utils";
import { getListingTechnicalGaps } from "@/lib/technical-gap";
import { scoreApplication } from "@/lib/application-fit";
import { leewayForBudget } from "@/lib/rate-leeway";
import type { Prisma } from "@prisma/client";

export const openCallInclude = {
  venue: { select: { venueName: true, profileImage: true, bannerImage: true } },
  _count: { select: { applications: true } },
  slots: { orderBy: { order: "asc" as const } },
} satisfies Prisma.JobListingInclude;

/**
 * `forPublicDisplay: true` suppresses real budget numbers at the
 * serialization boundary when the venue chose to hide them (hideBudget) -
 * the client never receives the real figures at all, not just a UI-level
 * mask. Internal callers (matching/scoring, the venue's own management view)
 * pass false/omit so fit calculations still see real numbers.
 */
export function serializeCall(
  listing: Prisma.JobListingGetPayload<{ include: typeof openCallInclude }>,
  options: { forPublicDisplay?: boolean } = {}
) {
  const suppress = options.forPublicDisplay && listing.hideBudget;
  return {
    id: listing.id, sharePath: callSharePath(listing), shareUrl: siteUrl(callSharePath(listing)), title: listing.title, description: listing.description,
    venueName: listing.venue.venueName, venueImage: listing.venue.profileImage ?? null, venueBanner: listing.venue.bannerImage ?? null, externalVenueName: listing.externalVenueName,
    eventType: listing.eventType, location: listing.location, venueAddress: listing.venueAddress,
    eventDate: listing.eventDate?.toISOString().slice(0, 10) ?? null,
    startTime: listing.startTime, endTime: listing.endTime, timeZone: listing.timeZone,
    applicationDeadline: listing.applicationDeadline?.toISOString() ?? null,
    budgetMin: suppress ? 0 : listing.budgetMin, budgetMax: suppress ? 0 : listing.budgetMax,
    hideBudget: listing.hideBudget, currency: listing.currency,
    genres: Array.isArray(listing.genres) ? listing.genres as string[] : [],
    offeredPaymentStructures: listing.offeredPaymentStructures, depositPercent: listing.depositPercent,
    stageSpecs: listing.stageSpecs, useVenueEquipment: listing.useVenueEquipment,
    eventEquipment: Array.isArray(listing.eventEquipment) ? listing.eventEquipment as { equipmentId: string; quantity: number }[] : [],
    requiredServices: Array.isArray(listing.requiredServices) ? listing.requiredServices as string[] : [],
    equipmentProvided: Array.isArray(listing.equipmentProvided) ? listing.equipmentProvided as string[] : [],
    applicantCount: listing._count.applications, isPromoted: listing.isPromoted, status: listing.status,
    slots: listing.slots.map((slot) => ({
      id: slot.id, label: slot.label, filled: slot.filled, reserved: Boolean(slot.reservedByApplicationId) && !slot.filled,
      budgetMin: suppress ? null : slot.budgetMin, budgetMax: suppress ? null : slot.budgetMax,
      startTime: slot.startTime, endTime: slot.endTime,
    })),
  };
}
export type OpenCallRow = ReturnType<typeof serializeCall>;

export async function listOpenCalls(filters: { q?: string; genre?: string; minBudget?: number; maxBudget?: number; technicalFit?: boolean } = {}, musicianId?: string) {
  const listings = await prisma.jobListing.findMany({
    where: {
      status: "published", venue: { user: { deletedAt: null } },
      ...(filters.q ? { OR: [{ title: { contains: filters.q, mode: "insensitive" } }, { location: { contains: filters.q, mode: "insensitive" } }] } : {}),
    },
    include: openCallInclude,
    orderBy: [{ isPromoted: "desc" }, { createdAt: "desc" }],
  });
  const artist = musicianId ? await prisma.musicianProfile.findFirst({
    where: { id: musicianId, user: { deletedAt: null } }, include: { genrePicks: { include: { subtype: true } } },
  }) : null;
  const calls = await Promise.all(listings.filter((listing) => isCallOpen(listing) && listing.eventStartsAt && listing.eventEndsAt).map(async (listing) => {
    // Fit scoring and budget filtering always use the real numbers, even when
    // hideBudget is set - suppression is a display-layer concern only
    // (applied via forPublicDisplay below), so matching/filtering never
    // silently breaks for a listing whose budget is hidden from view.
    const call = serializeCall(listing, { forPublicDisplay: true });
    const gaps = artist ? await getListingTechnicalGaps(artist.id, listing) : undefined;
    const fit = artist ? await scoreApplication({
      musicianId: artist.id, venueId: listing.venueId, listingGenreSlugs: call.genres,
      artistGenreSlugs: artist.genrePicks.map((p) => p.subtype.slug),
      proposedFee: artist.performanceFee, budgetMin: listing.budgetMin, budgetMax: listing.budgetMax, technicalGaps: gaps,
    }) : undefined;
    return {
      call: { ...call, technicalGaps: gaps, fit },
      realBudgetMin: listing.budgetMin,
      realBudgetMax: listing.budgetMax,
      realSlots: listing.slots,
    };
  }));
  return calls
    .filter(({ call, realBudgetMin, realBudgetMax, realSlots }) =>
      call.slots.some((slot, index) => {
        if (slot.filled || slot.reserved) return false;
        const slotMax = realSlots[index]?.budgetMax ?? realBudgetMax;
        const slotMin = realSlots[index]?.budgetMin ?? realBudgetMin;
        // "Shop up" leeway: an artist's stated floor (minBudget) can be
        // slightly undercut by a call paying a bit less, tiered by the
        // call's own budget so the tolerance scales with price point.
        if (filters.minBudget !== undefined) {
          const { below } = leewayForBudget(slotMax);
          if (slotMax < filters.minBudget * (1 - below)) return false;
        }
        if (filters.maxBudget !== undefined && slotMin > filters.maxBudget) return false;
        return true;
      })
      && (!filters.genre || call.genres.includes(filters.genre))
      && (!filters.technicalFit || call.technicalGaps?.length === 0))
    .map(({ call }) => call);
}
