import { z } from "zod/v4";
import { prisma } from "@/lib/db";
import { parseMediaUrl } from "@/lib/media-embed";
import { FILM_FORMAT_SLUGS } from "@/lib/film-formats";

export const MAX_PORTFOLIO_WORKS = 24;
export const MAX_TAGS_PER_WORK = 6;

const slugList = z.array(z.string().min(1).max(80)).max(MAX_TAGS_PER_WORK).default([]);

export const portfolioWorkSchema = z.object({
  id: z.string().max(40).optional(),
  url: z.string().max(300).superRefine((value, ctx) => {
    if (!parseMediaUrl(value)) ctx.addIssue({ code: "custom", message: "Use a link from YouTube, Vimeo, SoundCloud, Mixcloud, Apple Music or Audiomack." });
  }).transform((value) => parseMediaUrl(value)?.url ?? value),
  title: z.string().trim().max(100).default(""),
  description: z.string().trim().max(600).default(""),
  year: z.number().int().min(1950).max(new Date().getFullYear() + 1).nullable().default(null),
  role: z.string().trim().max(80).default(""),
  featured: z.boolean().default(false),
  genreSlugs: slugList,
  formatSlugs: z.array(z.enum(FILM_FORMAT_SLUGS as [string, ...string[]])).max(MAX_TAGS_PER_WORK).default([]),
});

export const portfolioSchema = z.object({ works: z.array(portfolioWorkSchema).max(MAX_PORTFOLIO_WORKS) });
export type PortfolioWorkInput = z.infer<typeof portfolioWorkSchema>;

/** Returns the slugs that aren't real genres, so a bad tag is reported instead of silently saved. */
export async function unknownGenreSlugs(slugs: string[]) {
  const unique = [...new Set(slugs)];
  if (!unique.length) return [];
  const found = await prisma.genreSubtype.findMany({ where: { slug: { in: unique } }, select: { slug: true } });
  const known = new Set(found.map((g) => g.slug));
  return unique.filter((slug) => !known.has(slug));
}

/** Works in display order: featured first, then the artist's own order. */
export function sortWorks<T extends { featured: boolean; position: number }>(works: T[]) {
  return [...works].sort((a, b) => Number(b.featured) - Number(a.featured) || a.position - b.position);
}
