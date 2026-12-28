/** Client-safe: what a profile still needs, in the order that's quickest and most useful to do. */

export interface CompletionStep {
  key: string;
  label: string;
  /** Why it matters, shown next to an unfinished step. */
  why: string;
  done: boolean;
  href: string;
}

export interface CompletionSummary {
  steps: CompletionStep[];
  done: number;
  total: number;
  percent: number;
  next: CompletionStep | null;
}

function summarize(steps: CompletionStep[]): CompletionSummary {
  const done = steps.filter((s) => s.done).length;
  return { steps, done, total: steps.length, percent: Math.round((done / steps.length) * 100), next: steps.find((s) => !s.done) ?? null };
}

export interface MusicianCompletionInput {
  location: string;
  bio: string;
  profileImage: string | null;
  categoryCount: number;
  genreCount: number;
  /** False when none of the creative's roles are in music and audio, where genre means little. */
  usesGenre?: boolean;
  socialLinks: Record<string, string | undefined>;
  albumCount: number;
  performanceFee: number | null;
  hourlyFee: number | null;
  dayFee: number | null;
  riderCount: number;
  /** Stripe can send money to this creative. */
  payoutsReady?: boolean;
  /** Has copied or shared their profile link at least once. */
  profileShared?: boolean;
}

const BASE = "/musician/profile";

export function musicianCompletion(m: MusicianCompletionInput): CompletionSummary {
  const hasLink = Object.values(m.socialLinks).some((value) => Boolean(value?.trim()));
  return summarize([
    { key: "role", label: "Pick what you do", why: "Clients filter by role, so this is how you get found.", done: m.categoryCount > 0, href: `${BASE}#discovery` },
    { key: "location", label: "Add your location", why: "Clients search by place and look for people nearby.", done: m.location.trim().length > 0, href: `${BASE}#profile-details` },
    ...(m.usesGenre === false ? [] : [{ key: "genre", label: "Choose your genre", why: "Genre is the other main way clients narrow a search.", done: m.genreCount > 0, href: `${BASE}#profile-details` }]),
    { key: "bio", label: "Write a short bio", why: "A couple of sentences is what clients read before they book.", done: m.bio.trim().length >= 40, href: `${BASE}#profile-details` },
    { key: "photo", label: "Add a profile photo", why: "Profiles with a face or artwork feel real and get opened more.", done: Boolean(m.profileImage), href: `${BASE}#discovery` },
    { key: "work", label: "Show your work", why: "Link a stream, reel or portfolio, or import your releases.", done: hasLink || m.albumCount > 0, href: `${BASE}#links` },
    { key: "rates", label: "Share your rates", why: "Clients can filter by budget. Leave it blank if you'd rather discuss.", done: [m.performanceFee, m.hourlyFee, m.dayFee].some((fee) => fee != null && fee > 0), href: `${BASE}#discovery` },
    { key: "payouts", label: "Set up payouts", why: "Where your fee is sent after each booking. It takes about five minutes with Stripe.", done: Boolean(m.payoutsReady), href: "/musician/payouts" },
    { key: "rider", label: "List your technical requirements", why: "Clients see what you need and whether their setup covers it.", done: m.riderCount > 0, href: `${BASE}#rider` },
    { key: "share", label: "Share your profile", why: "Put your short link in your bio or send it to people who hire you. They can book you straight from it.", done: Boolean(m.profileShared), href: "/musician#share-profile" },
  ]);
}

export interface VenueCompletionInput {
  description: string;
  location: string;
  capacity: number;
  venueType: string;
  equipmentCount: number;
  hasPaymentMethod: boolean;
  listingCount: number;
}

const VBASE = "/venue/profile";

// Businesses that hire but have no space of their own, so in-house equipment doesn't apply.
const NO_SPACE_TYPES = new Set(["Production Company", "Agency / Brand", "Corporate Event"]);

export function venueCompletion(v: VenueCompletionInput): CompletionSummary {
  const hasSpace = v.capacity > 0 || (Boolean(v.venueType) && v.venueType !== "Other" && !NO_SPACE_TYPES.has(v.venueType));
  return summarize([
    { key: "location", label: "Add your location", why: "Creatives look for work in their area.", done: v.location.trim().length > 0, href: `${VBASE}#venue-details` },
    { key: "description", label: "Describe your venue or business", why: "A few sentences about the space, the audience or the kind of work you hire for.", done: v.description.trim().length >= 40, href: `${VBASE}#venue-details` },
    { key: "type", label: "Choose your venue type", why: "Helps creatives judge whether the work is the right fit. Add a capacity too if you host events.", done: v.capacity > 0 || (Boolean(v.venueType) && v.venueType !== "Other"), href: `${VBASE}#venue-details` },
    { key: "payment", label: "Add a payment card", why: "Needed to book creatives. You're only charged when one accepts.", done: v.hasPaymentMethod, href: "/venue/payment-methods" },
    ...(hasSpace ? [{ key: "equipment", label: "List your in-house equipment", why: "Creatives see what's covered and what they need to bring.", done: v.equipmentCount > 0, href: `${VBASE}#equipment` }] : []),
    { key: "listing", label: "Post your first open call", why: "Let creatives come to you.", done: v.listingCount > 0, href: "/venue/jobs" },
  ]);
}
