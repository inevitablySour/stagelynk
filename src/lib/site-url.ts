/** Absolute URL for a path on this site, for share links and link previews. */
export function siteUrl(path = "/") {
  const origin = new URL(process.env.AUTH_URL ?? process.env.NEXTAUTH_URL ?? "https://www.indiecentral.eu").origin;
  return new URL(path, origin).toString();
}
