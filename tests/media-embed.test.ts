import assert from "node:assert/strict";
import test from "node:test";
import { parseMediaUrl, isBandcampPageWithoutId, mediaLinkProblem } from "../src/lib/media-embed";

test("recognises supported media links", () => {
  assert.equal(parseMediaUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=5")?.embedUrl, "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
  assert.equal(parseMediaUrl("https://youtu.be/dQw4w9WgXcQ")?.provider, "youtube");
  assert.equal(parseMediaUrl("https://www.youtube.com/shorts/dQw4w9WgXcQ")?.provider, "youtube");
  assert.match(parseMediaUrl("https://www.youtube.com/playlist?list=PLabcdefghij123")?.embedUrl ?? "", /videoseries\?list=PLabcdefghij123$/);
  assert.equal(parseMediaUrl("https://vimeo.com/76979871/abcdef1234")?.embedUrl, "https://player.vimeo.com/video/76979871?h=abcdef1234");
  assert.equal(parseMediaUrl("https://soundcloud.com/forss/flickermood")?.kind, "audio");
  assert.equal(parseMediaUrl("https://www.mixcloud.com/NTSRadio/some-show/")?.provider, "mixcloud");
  assert.equal(parseMediaUrl("https://music.apple.com/us/album/some-album/123456")?.embedUrl, "https://embed.music.apple.com/us/album/some-album/123456");
  assert.equal(parseMediaUrl("https://audiomack.com/artist/song/title")?.embedUrl, "https://audiomack.com/embed/song/artist/title");
});

test("rejects unsafe or unsupported links", () => {
  for (const bad of [
    "http://youtu.be/dQw4w9WgXcQ", "https://evil.com/watch?v=dQw4w9WgXcQ", "https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ",
    "javascript:alert(1)", "https://user:pw@youtube.com/watch?v=dQw4w9WgXcQ", "https://youtube.com:8443/watch?v=dQw4w9WgXcQ",
    "https://soundcloud.com/discover", "https://vimeo.com/channels", "https://www.youtube.com/watch?v=short", "", "not a url",
  ]) assert.equal(parseMediaUrl(bad), null, bad);
});

test("Bandcamp: embed code gives a player and keeps the release page link", () => {
  const code = `<iframe style="border: 0; width: 100%; height: 120px;" src="https://bandcamp.com/EmbeddedPlayer/album=1536701931/size=large/bgcol=ffffff/linkcol=0687f5/tracklist=false/artwork=small/transparent=true/" seamless><a href="https://nu-age.bandcamp.com/album/the-long-close">The Long Close by Nu Age</a></iframe>`;
  const media = parseMediaUrl(code);
  assert.equal(media?.provider, "bandcamp");
  assert.equal(media?.kind, "audio");
  assert.equal(media?.url, "https://nu-age.bandcamp.com/album/the-long-close#album=1536701931");
  assert.ok(media?.embedUrl.startsWith("https://bandcamp.com/EmbeddedPlayer/album=1536701931/"));
  // The stored link parses back to the same player.
  assert.equal(parseMediaUrl(media!.url)?.embedUrl, media?.embedUrl);
});

test("Bandcamp: a track inside an album plays the track", () => {
  const media = parseMediaUrl(`<iframe src="https://bandcamp.com/EmbeddedPlayer/album=111/size=large/track=222/transparent=true/"><a href="https://x.bandcamp.com/track/song">Song</a></iframe>`);
  assert.ok(media?.embedUrl.startsWith("https://bandcamp.com/EmbeddedPlayer/track=222/"));
  assert.equal(media?.url, "https://x.bandcamp.com/track/song#track=222");
});

test("Bandcamp: player link without a page, and plain page links", () => {
  assert.equal(parseMediaUrl("https://bandcamp.com/EmbeddedPlayer/album=42/size=large/")?.url, "https://bandcamp.com/EmbeddedPlayer/album=42/");
  assert.equal(parseMediaUrl("https://nu-age.bandcamp.com/album/the-long-close"), null);
  assert.equal(isBandcampPageWithoutId("https://nu-age.bandcamp.com/album/the-long-close"), true);
  assert.match(mediaLinkProblem("https://nu-age.bandcamp.com/album/the-long-close"), /embed code/);
  assert.equal(isBandcampPageWithoutId("https://vimeo.com/123456"), false);
});

test("Bandcamp: embed code can't point the player or the page link anywhere else", () => {
  assert.equal(parseMediaUrl(`<iframe src="https://evil.example/EmbeddedPlayer/album=1/"></iframe>`), null);
  assert.equal(parseMediaUrl(`<iframe src="https://bandcamp.com/EmbeddedPlayer/album=abc/"></iframe>`), null);
  // A page link on another host is dropped; the player still works.
  const media = parseMediaUrl(`<iframe src="https://bandcamp.com/EmbeddedPlayer/album=7/"><a href="https://evil.example/album/x">x</a></iframe>`);
  assert.equal(media?.url, "https://bandcamp.com/EmbeddedPlayer/album=7/");
  assert.equal(parseMediaUrl("https://nu-age.bandcamp.com/album/x#album=1;alert(1)"), null);
  assert.equal(parseMediaUrl("https://bandcamp.com.evil.example/album/x#album=1"), null);
});
