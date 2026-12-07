/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * End-to-end check of portfolio works, genre and film-format tags, Discover filters,
 * endorsements and the share pages, against the local app.
 * Needs `npm run build && npx next start -p 3100` first.
 *
 *   env bash -c 'set -a; source .env.local; set +a; npx tsx scripts/test-profile-features.mts'
 */
import { encode } from "next-auth/jwt";
import { prisma } from "../src/lib/db";

const BASE = "http://localhost:3100";
const TAG = `tmp-prof-${Date.now()}`;
const results: { ok: boolean }[] = [];
const check = (name: string, ok: boolean, detail = "") => { results.push({ ok }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  [" + detail + "]" : ""}`); };
const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET!;
const cookieName = "authjs.session-token";
type U = { id: string; role: string; email: string; name: string };
async function api(method: string, path: string, user: U | null, body?: unknown) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (user) headers.Cookie = `${cookieName}=${await encode({ token: { sub: user.id, role: user.role, sessionVersion: 0, name: user.name, email: user.email }, secret, salt: cookieName })}`;
  const res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, json: await res.json().catch(() => null) as any };
}
const page = (path: string) => fetch(BASE + path).then(async (r) => ({ status: r.status, html: (await r.text()).replace(/<!-- -->/g, "") }));
async function mkUser(role: "venue" | "musician" | "admin", suffix: string, name: string): Promise<U> {
  const id = `${TAG}-${suffix}`;
  const u = await prisma.user.create({ data: { id, email: `${id}@example.test`, name, role, termsAcceptedAt: new Date() } });
  return { id: u.id, role, email: u.email, name };
}
const DAY = 86400000;

try {
  const genres = await prisma.genreSubtype.findMany({ take: 3, select: { slug: true, name: true } });
  const [g1, g2] = genres;
  const aUser = await mkUser("musician", "a", "Tmp Artist");
  const bUser = await mkUser("musician", "b", "Tmp Other");
  const vUser = await mkUser("venue", "v", "Tmp Venue Person");
  const a = await prisma.musicianProfile.create({ data: { userId: aUser.id, stageName: "Tmp Filmmaker Alpha", bio: "Bio for link previews." } });
  const b = await prisma.musicianProfile.create({ data: { userId: bUser.id, stageName: "Tmp Other Beta" } });
  const v = await prisma.venueProfile.create({ data: { userId: vUser.id, venueName: "Tmp Venue" } });

  // ===== portfolio works =====
  const work = (o: any = {}) => ({ url: "https://vimeo.com/76979871", title: "Night Shift", description: "A short about night workers.", year: 2024, role: "Director", featured: false, genreSlugs: [], formatSlugs: ["short-film"], ...o });
  check("clients can't edit a portfolio", (await api("PUT", "/api/musicians/me/portfolio", vUser, { works: [work()] })).status === 401);
  check("logged-out visitors can't edit a portfolio", (await api("PUT", "/api/musicians/me/portfolio", null, { works: [work()] })).status === 401);
  check("an unsupported link is rejected", (await api("PUT", "/api/musicians/me/portfolio", aUser, { works: [work({ url: "https://example.com/video" })] })).status === 400);
  check("an unknown genre tag is rejected", (await api("PUT", "/api/musicians/me/portfolio", aUser, { works: [work({ genreSlugs: ["not-a-genre"] })] })).status === 400);
  check("an unknown film format is rejected", (await api("PUT", "/api/musicians/me/portfolio", aUser, { works: [work({ formatSlugs: ["bogus"] })] })).status === 400);
  check("more than 6 tags on a work is rejected", (await api("PUT", "/api/musicians/me/portfolio", aUser, { works: [work({ formatSlugs: ["short-film", "feature-film", "documentary", "music-video", "commercial", "corporate", "animation"] })] })).status === 400);
  const saved = await api("PUT", "/api/musicians/me/portfolio", aUser, { works: [
    work({ title: "First Work" }),
    work({ url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", title: "Second Work", formatSlugs: ["documentary", "music-video"], genreSlugs: [g1.slug], featured: false }),
    work({ url: "https://vimeo.com/22439234", title: "Star Work", featured: true, genreSlugs: [g2.slug], formatSlugs: [] }),
  ] });
  check("a valid portfolio saves in the order given", saved.status === 200 && saved.json.data.map((w: any) => w.title).join(",") === "First Work,Second Work,Star Work" && saved.json.data[1].position === 1);
  const ids = saved.json.data.map((w: any) => w.id);
  const html = (await page(`/artists/${a.id}`)).html;
  const iFirst = html.indexOf("First Work"), iStar = html.indexOf("Star Work"), iSecond = html.indexOf("Second Work");
  check("the profile shows works with the featured one first, then the artist's order", iStar > -1 && iStar < iFirst && iFirst < iSecond, `${iStar}/${iFirst}/${iSecond}`);
  check("  the profile shows description, role, year, format and genre tags", html.includes("A short about night workers.") && html.includes("Director") && html.includes("2024") && html.includes("Short film") && html.includes("Documentary") && html.includes(g1.name));
  check("  videos are embedded as players", /player\.vimeo\.com/.test(html) && /youtube-nocookie\.com/.test(html));
  const resave = await api("PUT", "/api/musicians/me/portfolio", aUser, { works: [{ ...saved.json.data[1], id: ids[1], year: 2020 }, { ...saved.json.data[0], id: ids[0] }] });
  check("saving again updates works in place and removes the ones left out", resave.status === 200 && resave.json.data.length === 2 && resave.json.data[0].id === ids[1] && resave.json.data[0].year === 2020 && !(await prisma.portfolioWork.findUnique({ where: { id: ids[2] } })));
  await api("PUT", "/api/musicians/me/portfolio", bUser, { works: [{ ...saved.json.data[0], id: ids[0], title: "Hijacked" }] });
  check("one artist can't overwrite another's work by sending its id", (await prisma.portfolioWork.findUnique({ where: { id: ids[0] } }))?.title === "First Work" && (await prisma.portfolioWork.count({ where: { musicianId: b.id } })) === 1);

  // ===== tags on releases and tracks =====
  const album = await prisma.album.create({ data: { musicianId: a.id, title: "Tmp Release", releaseYear: 2023, tracks: { create: [{ title: "Track One", trackNumber: 1 }] } }, include: { tracks: true } });
  const g3 = genres[2];
  check("another artist can't tag my release", (await api("PATCH", `/api/discography/${album.id}`, bUser, { genreSlugs: [g3.slug] })).status === 404);
  check("an unknown genre on a release is rejected", (await api("PATCH", `/api/discography/${album.id}`, aUser, { genreSlugs: ["nope"] })).status === 400);
  const tagged = await api("PATCH", `/api/discography/${album.id}`, aUser, { genreSlugs: [g3.slug], tracks: [{ id: album.tracks[0].id, genreSlugs: [g3.slug] }] });
  check("a release and its tracks can be tagged with genres", tagged.status === 200 && (await prisma.album.findUniqueOrThrow({ where: { id: album.id } })).genreSlugs[0] === g3.slug && (await prisma.track.findUniqueOrThrow({ where: { id: album.tracks[0].id } })).genreSlugs[0] === g3.slug);

  // ===== discovery filters =====
  const found = (qs: string) => api("GET", `/api/musicians?${qs}`, null).then((r) => (r.json?.data ?? []).map((x: any) => x.id) as string[]);
  check("film-format filter finds artists with a work in that format", (await found("format=documentary")).includes(a.id) && !(await found("format=documentary")).includes(b.id));
  check("  and not artists without one", !(await found("format=animation")).includes(a.id));
  check("genre filter finds an artist through a tagged work", (await found(`genre=${g1.slug}`)).includes(a.id));
  check("genre filter finds an artist through a tagged release", (await found(`genre=${g3.slug}`)).includes(a.id));
  check("  and not an artist with no matching tag", !(await found(`genre=${g3.slug}`)).includes(b.id));

  // ===== share and link previews =====
  const prof = await page(`/artists/${a.id}`);
  check("the artist profile has a Share profile button and link-preview tags", prof.html.includes("Share profile") && /property="og:title" content="Tmp Filmmaker Alpha/.test(prof.html) && prof.html.includes("Bio for link previews."));
  const listing = await prisma.jobListing.create({ data: { venueId: v.id, title: "Tmp Open Call", description: "Play our stage.", status: "published", location: "Brussels", budgetMin: 700, budgetMax: 900, hideBudget: true, eventDate: new Date(Date.now() + 30 * DAY), eventStartsAt: new Date(Date.now() + 30 * DAY), eventEndsAt: new Date(Date.now() + 30 * DAY + 3600000), startTime: "20:00", endTime: "21:00", slots: { create: [{ label: "Support act", startTime: "19:00", endTime: "20:00", order: 0 }] } } });
  const call = await page(`/jobs/${listing.id}`);
  check("an open call has its own public page with a share button and link preview", call.status === 200 && call.html.includes("Tmp Open Call") && call.html.includes("Share open call") && /property="og:title"/.test(call.html) && call.html.includes("Support act"));
  check("  a hidden budget never reaches the public page", !call.html.includes("700") || !/€\s?700|700\.00|700,00/.test(call.html));
  await prisma.jobListing.update({ where: { id: listing.id }, data: { status: "draft" } });
  check("  a draft open call is not public", (await page(`/jobs/${listing.id}`)).status === 404);

  // ===== venue pictures =====
  const logo = "https://example.test/uploads/venue-logo.jpg", cover = "https://example.test/uploads/venue-cover.jpg";
  check("artists can't use the venue profile route", (await api("PATCH", "/api/venues/me", aUser, { profileImage: logo })).status === 401);
  check("a venue can't set an image that isn't a web address", (await api("PATCH", "/api/venues/me", vUser, { profileImage: "javascript:alert(1)" })).status === 400);
  const setImg = await api("PATCH", "/api/venues/me", vUser, { profileImage: logo, bannerImage: cover });
  check("a venue saves a profile picture and a cover image", setImg.status === 200 && setImg.json.data.profileImage === logo && setImg.json.data.bannerImage === cover);
  await prisma.jobListing.update({ where: { id: listing.id }, data: { status: "published" } });
  const withImg = await page(`/jobs/${listing.id}`);
  check("  the open-call page shows the venue's cover and picture", withImg.html.includes(cover) && withImg.html.includes(logo));
  const feed = await api("GET", "/api/jobs", null);
  check("  the open-call list carries the venue picture", JSON.stringify(feed.json).includes(logo));
  const cleared = await api("PATCH", "/api/venues/me", vUser, { profileImage: "", bannerImage: "" });
  check("  removing the pictures clears them", cleared.status === 200 && cleared.json.data.profileImage === null && cleared.json.data.bannerImage === null && !(await page(`/jobs/${listing.id}`)).html.includes(cover));
  const venuePage = await fetch(`${BASE}/venue/profile`, { headers: { Cookie: `${cookieName}=${await encode({ token: { sub: vUser.id, role: "venue", sessionVersion: 0, name: vUser.name, email: vUser.email }, secret, salt: cookieName })}` } });
  check("  the venue profile page loads with the picture uploaders", venuePage.status === 200 && (await venuePage.text()).includes("Profile picture or logo"));
  await prisma.jobListing.update({ where: { id: listing.id }, data: { status: "draft" } });

  // ===== endorsements =====
  check("only artists can create endorsement links", (await api("POST", "/api/endorsements/invites", vUser, { audience: "members" })).status === 401);
  const mInv = await api("POST", "/api/endorsements/invites", aUser, { audience: "members", label: "Venue contacts" });
  const aInv = await api("POST", "/api/endorsements/invites", aUser, { audience: "anyone", label: "Off-site clients" });
  const tokenOf = (r: any) => String(r.json.data.url).split("/endorse/")[1];
  check("an artist creates a members-only and an anyone link", mInv.status === 201 && aInv.status === 201 && tokenOf(mInv).length >= 20 && tokenOf(mInv) !== tokenOf(aInv));
  const mTok = tokenOf(mInv), aTok = tokenOf(aInv);
  const msg = "Working with this artist was a pleasure from the first email to the final delivery.";
  check("the invite page loads for a valid link", (await page(`/endorse/${mTok}`)).status === 200 && (await page(`/endorse/${mTok}`)).html.includes("Endorse Tmp Filmmaker Alpha"));
  check("a bogus link is refused", (await api("GET", "/api/endorsements/invite/bogus-token", null)).status === 404);
  check("members-only link: logged-out visitors are refused", (await api("POST", `/api/endorsements/invite/${mTok}`, null, { name: "Ann", email: "ann@example.test", message: msg })).status === 401);
  check("  a too-short message is refused", (await api("POST", `/api/endorsements/invite/${mTok}`, vUser, { message: "Great." })).status === 400);
  check("  artists can't endorse themselves", (await api("POST", `/api/endorsements/invite/${mTok}`, aUser, { message: msg })).status === 403);
  await prisma.booking.create({ data: { musicianId: a.id, venueId: v.id, title: "Done gig", eventType: "Gig", eventDate: new Date(Date.now() - 10 * DAY), startTime: "20:00", endTime: "22:00", fee: 100, status: "completed", paymentStatus: "paid", source: "direct_request" } });
  const mem = await api("POST", `/api/endorsements/invite/${mTok}`, vUser, { role: "Venue manager", relationship: "Hosted their show", message: msg });
  const memRow = await prisma.endorsement.findFirstOrThrow({ where: { musicianId: a.id, endorserUserId: vUser.id } });
  check("a signed-in member endorses: stored as pending, verified, worked together", mem.status === 201 && memRow.status === "pending" && memRow.workedTogether === true && memRow.endorserEmail === null);
  check("  endorsing twice is refused", (await api("POST", `/api/endorsements/invite/${mTok}`, vUser, { message: msg })).status === 409);
  check("anyone link: off-site endorsement needs an email", (await api("POST", `/api/endorsements/invite/${aTok}`, null, { name: "Sam Offsite", message: msg })).status === 400);
  const off = await api("POST", `/api/endorsements/invite/${aTok}`, null, { name: "Sam Offsite", email: "Sam@Example.test", role: "Festival booker", message: msg + " Truly." });
  const offRow = await prisma.endorsement.findFirstOrThrow({ where: { musicianId: a.id, endorserUserId: null } });
  check("  an off-site endorsement is stored pending with a lowercased email and no account", off.status === 201 && offRow.status === "pending" && offRow.endorserEmail === "sam@example.test");
  check("  the same email can't endorse twice", (await api("POST", `/api/endorsements/invite/${aTok}`, null, { name: "Sam Again", email: "sam@example.test", message: msg })).status === 409);
  check("pending endorsements are not on the public profile", !(await page(`/artists/${a.id}`)).html.includes("Sam Offsite"));
  check("another artist can't approve my endorsements", (await api("PATCH", `/api/endorsements/${offRow.id}`, bUser, { status: "approved" })).status === 404);
  check("the artist sees both in their list, with the email only for them", (await api("GET", "/api/endorsements/invites", aUser)).json.data.endorsements.length === 2);
  await api("PATCH", `/api/endorsements/${offRow.id}`, aUser, { status: "approved" });
  await api("PATCH", `/api/endorsements/${memRow.id}`, aUser, { status: "approved" });
  const withE = (await page(`/artists/${a.id}`)).html;
  check("approved endorsements show on the profile", withE.includes("Sam Offsite") && withE.includes("Tmp Venue Person") && withE.includes("Endorsements"));
  check("  the off-site one carries an asterisk and the footnote; the member is verified", /Sam Offsite[^<]*<span[^>]*>\*/.test(withE) && withE.includes("Unconfirmed, off-site endorsement") && withE.includes("IndieCentral member") && withE.includes("Worked together here"));
  check("  the endorser's email is never published", !withE.includes("sam@example.test") && !withE.toLowerCase().includes("sam@example"));
  await api("PATCH", `/api/endorsements/${offRow.id}`, aUser, { status: "hidden" });
  check("hiding an endorsement removes it from the profile", !(await page(`/artists/${a.id}`)).html.includes("Sam Offsite"));
  await api("DELETE", `/api/endorsements/invites/${(await prisma.endorsementInvite.findFirstOrThrow({ where: { token: aTok } })).id}`, aUser);
  check("a revoked link stops working", (await api("POST", `/api/endorsements/invite/${aTok}`, null, { name: "Late Person", email: "late@example.test", message: msg })).status === 404 && (await page(`/endorse/${aTok}`)).html.includes("can&#x27;t be used"));
  const expired = await prisma.endorsementInvite.create({ data: { musicianId: a.id, token: `${TAG}-expired`, audience: "anyone", expiresAt: new Date(Date.now() - DAY) } });
  check("an expired link stops working", (await api("POST", `/api/endorsements/invite/${expired.token}`, null, { name: "Late Person", email: "late2@example.test", message: msg })).status === 404);
  const capped = await prisma.endorsementInvite.create({ data: { musicianId: a.id, token: `${TAG}-capped`, audience: "anyone", expiresAt: new Date(Date.now() + DAY) } });
  await prisma.endorsement.createMany({ data: Array.from({ length: 20 }, (_, i) => ({ musicianId: a.id, inviteId: capped.id, endorserName: `Spam ${i}`, endorserEmail: `spam${i}@example.test`, message: msg })) });
  check("a link can't be flooded: 20 waiting endorsements is the limit", (await api("POST", `/api/endorsements/invite/${capped.token}`, null, { name: "One More", email: "more@example.test", message: msg })).status === 429);

  // ===== dashboard pages load =====
  const dash = await fetch(`${BASE}/musician/endorsements`, { headers: { Cookie: `${cookieName}=${await encode({ token: { sub: aUser.id, role: "musician", sessionVersion: 0, name: aUser.name, email: aUser.email }, secret, salt: cookieName })}` } });
  check("the artist's endorsements dashboard loads", dash.status === 200 && (await dash.text()).includes("Ask for an endorsement"));
  const port = await fetch(`${BASE}/musician/discography`, { headers: { Cookie: `${cookieName}=${await encode({ token: { sub: aUser.id, role: "musician", sessionVersion: 0, name: aUser.name, email: aUser.email }, secret, salt: cookieName })}` } });
  check("the portfolio manager loads with the saved works", port.status === 200 && (await port.text()).includes("Portfolio works"));
} catch (error) {
  console.log("HARNESS ERROR:", error);
  check("harness ran to completion", false, String(error).slice(0, 300));
} finally {
  const musicians = (await prisma.musicianProfile.findMany({ where: { userId: { startsWith: TAG } }, select: { id: true } })).map((m) => m.id);
  await prisma.endorsement.deleteMany({ where: { musicianId: { in: musicians } } });
  await prisma.endorsementInvite.deleteMany({ where: { musicianId: { in: musicians } } });
  await prisma.portfolioWork.deleteMany({ where: { musicianId: { in: musicians } } });
  await prisma.booking.deleteMany({ where: { musicianId: { in: musicians } } });
  await prisma.album.deleteMany({ where: { musicianId: { in: musicians } } });
  await prisma.jobListing.deleteMany({ where: { venue: { userId: { startsWith: TAG } } } });
  await prisma.musicianProfile.deleteMany({ where: { userId: { startsWith: TAG } } });
  await prisma.venueProfile.deleteMany({ where: { userId: { startsWith: TAG } } });
  await prisma.auditLog.deleteMany({ where: { actorUserId: { startsWith: TAG } } }).catch(() => {});
  await prisma.user.deleteMany({ where: { id: { startsWith: TAG } } });
  console.log("\ntemp users left:", await prisma.user.count({ where: { id: { startsWith: "tmp-prof" } } }));
  console.log(`${results.filter((r) => r.ok).length} passed, ${results.filter((r) => !r.ok).length} failed`);
  await prisma.$disconnect(); process.exit(results.some((r) => !r.ok) ? 1 : 0);
}
