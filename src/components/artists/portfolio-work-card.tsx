import { MessageSquareQuote, Star } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { MediaPlayer } from "@/components/artists/media-player";
import { filmFormatLabel } from "@/lib/film-formats";

export interface PublicWork {
  id: string; url: string; title: string; description: string; year: number | null; role: string; featured: boolean;
  genreSlugs: string[]; formatSlugs: string[];
}

/** One work on a profile: the player, what it is and who did what, and its genre and format tags. */
export function PortfolioWorkCard({ work, genreNames, endorsementCount = 0 }: { work: PublicWork; genreNames: Record<string, string>; /** Approved endorsements about this work. */ endorsementCount?: number }) {
  const details = [work.year, work.role].filter(Boolean).join(" · ");
  return (
    <article id={`work-${work.id}`} className="min-w-0 scroll-mt-40 space-y-3">
      <MediaPlayer item={{ url: work.url, title: work.title || undefined }} />
      <div className="space-y-2 px-1">
        {(work.featured || details) && (
          <p className="flex flex-wrap items-center gap-2 text-xs text-muted">
            {work.featured && <span className="inline-flex items-center gap-1 font-medium text-brand"><Star className="h-3.5 w-3.5 fill-current" />Featured</span>}
            {details && <span>{details}</span>}
          </p>
        )}
        {endorsementCount > 0 && (
          <a href="#endorsements" className="inline-flex items-center gap-1.5 text-xs font-medium text-brand underline-offset-2 hover:underline">
            <MessageSquareQuote className="h-3.5 w-3.5" aria-hidden />Endorsed by {endorsementCount} {endorsementCount === 1 ? "person" : "people"}
          </a>
        )}
        {work.description && <p className="whitespace-pre-line break-words text-sm leading-6 text-muted">{work.description}</p>}
        {(work.formatSlugs.length > 0 || work.genreSlugs.length > 0) && (
          <div className="flex flex-wrap gap-1.5">
            {work.formatSlugs.map((slug) => <Badge key={slug} variant="secondary" className="text-xs">{filmFormatLabel(slug)}</Badge>)}
            {work.genreSlugs.map((slug) => <Badge key={slug} variant="outline" className="text-xs">{genreNames[slug] ?? slug}</Badge>)}
          </div>
        )}
      </div>
    </article>
  );
}
