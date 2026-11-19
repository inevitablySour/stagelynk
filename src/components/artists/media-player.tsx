import { parseMediaUrl, MEDIA_PROVIDER_LABELS, type FeaturedMediaItem } from "@/lib/media-embed";

export function MediaPlayer({ item }: { item: FeaturedMediaItem }) {
  const media = parseMediaUrl(item.url);
  if (!media) return null;
  const label = `${MEDIA_PROVIDER_LABELS[media.provider]}${item.title ? `: ${item.title}` : ""}`;
  return (
    <figure className="min-w-0 space-y-2">
      <div className={`overflow-hidden rounded-2xl border border-line bg-black ${media.kind === "video" ? "aspect-video" : ""}`} style={media.kind === "audio" ? { height: media.height } : undefined}>
        <iframe
          title={label}
          src={media.embedUrl}
          loading="lazy"
          allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          className="block h-full w-full border-0"
        />
      </div>
      <figcaption className="flex items-center justify-between gap-2 px-1 text-xs text-muted">
        <span className="truncate">{item.title || MEDIA_PROVIDER_LABELS[media.provider]}</span>
        <a href={media.url} target="_blank" rel="noopener noreferrer" className="shrink-0 font-medium text-brand hover:underline">Open on {MEDIA_PROVIDER_LABELS[media.provider]}</a>
      </figcaption>
    </figure>
  );
}
