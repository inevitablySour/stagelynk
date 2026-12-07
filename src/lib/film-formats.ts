/** Formats a film or audiovisual work can be tagged with, so it can be found in filters. */
export const FILM_FORMATS = [
  { slug: "short-film", label: "Short film" },
  { slug: "feature-film", label: "Feature film" },
  { slug: "documentary", label: "Documentary" },
  { slug: "music-video", label: "Music video" },
  { slug: "commercial", label: "Commercial / advert" },
  { slug: "corporate", label: "Corporate / brand film" },
  { slug: "live-session", label: "Live session / concert film" },
  { slug: "event-coverage", label: "Event coverage" },
  { slug: "animation", label: "Animation / motion graphics" },
  { slug: "social-content", label: "Social / short-form" },
  { slug: "series", label: "Series / episodic" },
  { slug: "photography", label: "Photography / stills" },
] as const;

export type FilmFormatSlug = (typeof FILM_FORMATS)[number]["slug"];
export const FILM_FORMAT_SLUGS: string[] = FILM_FORMATS.map((f) => f.slug);
export const filmFormatLabel = (slug: string) => FILM_FORMATS.find((f) => f.slug === slug)?.label ?? slug;
