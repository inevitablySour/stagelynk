import type { ArtistCallDealType } from "@prisma/client";
import { CATEGORY_GROUPS, GENRE_GROUPS } from "@/config";

/** Client-safe: no database imports. */
export const DEAL_TYPE_LABELS: Record<ArtistCallDealType, string> = {
  rate: "Day / hourly rate",
  milestone: "Milestone fee",
  split_credit: "50/50 split & credit",
};

/** Deals that pay money, so a budget range applies. A 50/50 split has none. */
export const PAID_DEAL_TYPES: ArtistCallDealType[] = ["rate", "milestone"];

/** What other creatives see for the budget. Hidden budgets arrive without numbers. */
export function artistCallBudgetLabel(call: { dealType: ArtistCallDealType; budgetMin: number | null; budgetMax: number | null; hideBudget: boolean }) {
  if (!PAID_DEAL_TYPES.includes(call.dealType)) return null;
  if (call.hideBudget) return "Discuss with the creative";
  const euros = (n: number) => `€${n.toLocaleString("en-IE", { maximumFractionDigits: 2 })}`;
  const { budgetMin: min, budgetMax: max } = call;
  if (min != null && max != null) return min === max ? euros(min) : `${euros(min)} – ${euros(max)}`;
  if (min != null) return `From ${euros(min)}`;
  if (max != null) return `Up to ${euros(max)}`;
  return null;
}

export const ROLE_OPTIONS = CATEGORY_GROUPS.flatMap((g) => g.subcategories.map((s) => ({ slug: s.slug, name: s.name, group: g.name })));
export const GENRE_OPTIONS = GENRE_GROUPS.flatMap((g) => g.subgenres.map((s) => ({ slug: s.slug, name: s.name, group: g.name })));

export const roleName = (slug: string) => ROLE_OPTIONS.find((r) => r.slug === slug)?.name ?? slug;
export const genreName = (slug: string) => GENRE_OPTIONS.find((g) => g.slug === slug)?.name ?? slug;

