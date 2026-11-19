import assert from "node:assert/strict";
import test from "node:test";
import { parseMediaUrl } from "../src/lib/media-embed";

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
