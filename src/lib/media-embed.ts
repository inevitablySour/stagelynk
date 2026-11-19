/**
 * Turns a pasted link into a safe, embeddable player. Only the hosts listed
 * here are accepted and every iframe URL is built from parts we parse out of
 * the link, so a pasted link can never point the iframe somewhere else. None of
 * these players needs an API key; the artist hosts the media on their own
 * account and we only store the link.
 */
export type MediaProvider = "youtube" | "vimeo" | "soundcloud" | "mixcloud" | "apple_music" | "audiomack";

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
  youtube: "YouTube", vimeo: "Vimeo", soundcloud: "SoundCloud", mixcloud: "Mixcloud", apple_music: "Apple Music", audiomack: "Audiomack",
};

export const MAX_FEATURED_MEDIA = 12;

const hostOf = (url: URL) => url.hostname.toLowerCase().replace(/^(www|m)\./, "");
const SOUNDCLOUD_RESERVED = new Set(["you", "discover", "stream", "upload", "search", "charts", "pages", "terms-of-use", "stations", "settings", "notifications", "messages", "tags", "people", "popular"]);

export function parseMediaUrl(input: string | undefined | null): MediaEmbed | null {
  if (!input) return null;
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
