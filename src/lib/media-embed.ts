/**
 * Turns a pasted link into a safe, embeddable player. Only the hosts listed
 * here are accepted and every iframe URL is built from parts we parse out of
 * the link, so a pasted link can never point the iframe somewhere else. None of
 * these players needs an API key; the artist hosts the media on their own
 * account and we only store the link.
 */
export type MediaProvider = "youtube" | "vimeo" | "soundcloud" | "mixcloud" | "bandcamp" | "apple_music" | "audiomack";

export interface MediaEmbed {
  provider: MediaProvider;
  kind: "video" | "audio";
  /** URL stored on the profile, normalised to https. */
  url: string;
  embedUrl: string;
  /** Player height in px; video players are 16:9 and ignore it. */
  height: number;
}

export const MEDIA_PROVIDER_LABELS: Record<MediaProvider, string> = {
  youtube: "YouTube", vimeo: "Vimeo", soundcloud: "SoundCloud", mixcloud: "Mixcloud", bandcamp: "Bandcamp", apple_music: "Apple Music", audiomack: "Audiomack",
};

export const MAX_FEATURED_MEDIA = 12;

/** For error messages and help text. */
export const SUPPORTED_MEDIA_SITES = "YouTube, Vimeo, SoundCloud, Mixcloud, Bandcamp, Apple Music or Audiomack";
/** Longest input accepted before it is turned into a link: Bandcamp embed code runs to a few hundred characters. */
export const MAX_MEDIA_INPUT = 2000;

const BANDCAMP_PAGE_HOST = /^[a-z0-9-]{1,63}\.bandcamp\.com$/;

/**
 * Bandcamp's player needs the release's numeric id, which isn't in the page
 * address and which Bandcamp won't give a server. So we take it from what
 * Bandcamp hands the artist: the embed code (Share / Embed) or its player
 * link. We keep the release page link with the id after a #, which browsers
 * never send, so "Open on Bandcamp" still goes to the page.
 */
function bandcampEmbed(type: "album" | "track", id: string, page: string | null): MediaEmbed {
  return {
    provider: "bandcamp", kind: "audio",
    url: page ? `${page}#${type}=${id}` : `https://bandcamp.com/EmbeddedPlayer/${type}=${id}/`,
    embedUrl: `https://bandcamp.com/EmbeddedPlayer/${type}=${id}/size=large/bgcol=333333/linkcol=ff8b3d/tracklist=false/artwork=small/transparent=true/`,
    height: 120,
  };
}

/** A track id wins over the album it sits in, so a track embed plays that track. */
function bandcampIdFrom(segments: string[]): { type: "album" | "track"; id: string } | null {
  let found: { type: "album" | "track"; id: string } | null = null;
  for (const segment of segments) {
    const match = /^(album|track)=(\d{1,12})$/.exec(segment);
    if (match && (!found || match[1] === "track")) found = { type: match[1] as "album" | "track", id: match[2] };
  }
  return found;
}

function bandcampPage(href: string | undefined | null): string | null {
  if (!href) return null;
  try {
    const url = new URL(href);
    const parts = url.pathname.split("/").filter(Boolean);
    if (url.protocol !== "https:" || !BANDCAMP_PAGE_HOST.test(url.hostname.toLowerCase()) || parts.length !== 2 || !["album", "track"].includes(parts[0]) || !/^[\w-]{1,120}$/.test(parts[1])) return null;
    return `https://${url.hostname.toLowerCase()}/${parts[0]}/${parts[1]}`;
  } catch { return null; }
}

/** Pulls the player link and release page out of Bandcamp's embed code. */
function fromBandcampEmbedCode(input: string): MediaEmbed | null {
  const src = /https:\/\/bandcamp\.com\/EmbeddedPlayer\/([^"'\s<>]{1,400})/i.exec(input);
  if (!src) return null;
  const id = bandcampIdFrom(src[1].split("/"));
  if (!id) return null;
  const href = /href=["'](https:\/\/[^"'\s<>]{1,300})["']/i.exec(input)?.[1];
  return bandcampEmbed(id.type, id.id, bandcampPage(href));
}

/** True for a plain Bandcamp release link, which can't be played without the embed code. */
export function isBandcampPageWithoutId(input: string | undefined | null) {
  const value = input?.trim() ?? "";
  return Boolean(bandcampPage(value.split("#")[0])) && !parseMediaUrl(value);
}

/** What to tell someone whose link we can't play. */
export function mediaLinkProblem(input: string): string {
  if (isBandcampPageWithoutId(input)) return "For Bandcamp, paste the embed code: on the release page choose Share / Embed, then Embed this album (or track), and copy the code.";
  return `Use a link from ${SUPPORTED_MEDIA_SITES}.`;
}

const hostOf = (url: URL) => url.hostname.toLowerCase().replace(/^(www|m)\./, "");
const SOUNDCLOUD_RESERVED = new Set(["you", "discover", "stream", "upload", "search", "charts", "pages", "terms-of-use", "stations", "settings", "notifications", "messages", "tags", "people", "popular"]);

export function parseMediaUrl(input: string | undefined | null): MediaEmbed | null {
  if (!input) return null;
  if (input.length > MAX_MEDIA_INPUT) return null;
  if (/<iframe/i.test(input)) return fromBandcampEmbedCode(input);
  let url: URL;
  try { url = new URL(input.trim()); } catch { return null; }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  const host = hostOf(url);
  const parts = url.pathname.split("/").filter(Boolean);

  if (host === "youtube.com" || host === "music.youtube.com" || host === "youtu.be") {
    const id = host === "youtu.be" ? parts[0]
      : parts[0] === "watch" ? url.searchParams.get("v")
      : ["shorts", "live", "embed", "v"].includes(parts[0]) ? parts[1] : null;
    if (id && /^[\w-]{11}$/.test(id)) {
      return { provider: "youtube", kind: "video", url: `https://www.youtube.com/watch?v=${id}`, embedUrl: `https://www.youtube-nocookie.com/embed/${id}`, height: 0 };
    }
    const list = parts[0] === "playlist" ? url.searchParams.get("list") : null;
    if (list && /^[\w-]{10,60}$/.test(list)) {
      return { provider: "youtube", kind: "video", url: `https://www.youtube.com/playlist?list=${list}`, embedUrl: `https://www.youtube-nocookie.com/embed/videoseries?list=${list}`, height: 0 };
    }
    return null;
  }

  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const segments = host === "player.vimeo.com" ? parts.slice(1) : parts;
    const id = segments[0];
    if (!id || !/^\d{5,12}$/.test(id)) return null;
    // Unlisted Vimeo links carry a hash, either in the path or as ?h=.
    const hash = [segments[1], url.searchParams.get("h")].find((v) => v && /^[a-f0-9]{6,20}$/i.test(v));
    return { provider: "vimeo", kind: "video", url: `https://vimeo.com/${id}${hash ? `/${hash}` : ""}`, embedUrl: `https://player.vimeo.com/video/${id}${hash ? `?h=${hash}` : ""}`, height: 0 };
  }

  if (host === "soundcloud.com") {
    if (parts.length < 2 || SOUNDCLOUD_RESERVED.has(parts[0].toLowerCase()) || !parts.every((p) => /^[\w.~%-]+$/.test(p))) return null;
    const canonical = `https://soundcloud.com/${parts.join("/")}`;
    const isSet = parts[1] === "sets";
    return { provider: "soundcloud", kind: "audio", url: canonical, embedUrl: `https://w.soundcloud.com/player/?url=${encodeURIComponent(canonical)}&color=%23ff8b3d&visual=false&show_comments=false`, height: isSet ? 300 : 166 };
  }

  if (host === "mixcloud.com") {
    if (parts.length < 2 || !parts.every((p) => /^[\w.~%-]+$/.test(p))) return null;
    const feed = `/${parts.join("/")}/`;
    return { provider: "mixcloud", kind: "audio", url: `https://www.mixcloud.com${feed}`, embedUrl: `https://www.mixcloud.com/widget/iframe/?hide_cover=1&light=0&feed=${encodeURIComponent(feed)}`, height: 120 };
  }

  if (host === "bandcamp.com" && parts[0] === "EmbeddedPlayer") {
    const id = bandcampIdFrom(parts.slice(1));
    return id ? bandcampEmbed(id.type, id.id, null) : null;
  }

  if (BANDCAMP_PAGE_HOST.test(host)) {
    const page = bandcampPage(`https://${host}${url.pathname}`);
    const id = bandcampIdFrom([url.hash.slice(1)]);
    return page && id ? bandcampEmbed(id.type, id.id, page) : null;
  }

  if (host === "music.apple.com") {
    const [country, type] = parts;
    if (!country || !/^[a-z]{2}$/.test(country) || !["album", "playlist", "song"].includes(type) || parts.length < 3 || !parts.every((p) => /^[\w.~%+-]+$/.test(p))) return null;
    const path = `/${parts.join("/")}`;
    return { provider: "apple_music", kind: "audio", url: `https://music.apple.com${path}`, embedUrl: `https://embed.music.apple.com${path}`, height: type === "song" ? 175 : 450 };
  }

  if (host === "audiomack.com") {
    const [artist, type, slug] = parts;
    if (!artist || !slug || !["song", "album"].includes(type) || ![artist, slug].every((p) => /^[\w.~%-]+$/.test(p))) return null;
    return { provider: "audiomack", kind: "audio", url: `https://audiomack.com/${artist}/${type}/${slug}`, embedUrl: `https://audiomack.com/embed/${type}/${artist}/${slug}`, height: type === "album" ? 400 : 252 };
  }

  return null;
}

export interface FeaturedMediaItem { url: string; title?: string }
