import Link from "next/link";
import {
  ArrowRight, CheckCircle2, ChevronDown, LayoutDashboard, Mic2, Search,
  Users, Megaphone,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Navbar } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
import { Reveal } from "@/components/landing/reveal";
import { RoleMarquee } from "@/components/landing/role-marquee";
import { ScrollStory, type StoryStep } from "@/components/landing/scroll-story";
import { AmbientGlow } from "@/components/common/ambient-glow";
import { APP_NAME, CATEGORY_GROUPS, GENRE_GROUPS } from "@/config";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth";
import { calculateMarketplaceFees, formatMoney, DEFAULT_PLATFORM_FEE_RATE, DEFAULT_PROCESSOR_PERCENT_RATE, DEFAULT_PROCESSOR_FIXED_FEE } from "@/lib/marketplace-fees";
import { paymentsInTestMode } from "@/components/common/payments-test-notice";
import { P2P_PLATFORM_FEE_RATE } from "@/lib/p2p-fees";
import type { UserRole } from "@prisma/client";

function getDashboardHref(role?: UserRole) {
  if (role === "admin") return "/admin/disputes";
  return role === "venue" ? "/venue" : "/musician";
}

/** A mix of real roles from every discipline, interleaved so no single field dominates the row. */
const FEATURED_ROLES = [
  "DJ", "Director of Photography / Cinematography", "Photographer", "Vocalist / Singer", "Video & Film Editor",
  "Set & Stage Designer", "Music Producer", "Actors / Actresses", "2D/3D/Stopmotion Animator", "Audio Mixing & Mastering Engineer",
  "Hair & Makeup Artist", "Visual & Digital Artist", "Band / Musical Group", "Colorist", "Creative Director", "Film Composer & Scoring",
].filter((name) => CATEGORY_GROUPS.some((group) => group.subcategories.some((sub) => sub.name === name)));

/** The coming Saturday as "Sat 19 Dec", so the sample chip never shows a past date. */
function nextSaturdayLabel(now = new Date()) {
  const date = new Date(now);
  date.setDate(date.getDate() + ((6 - date.getDay() + 7) % 7 || 7));
  return new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short" }).format(date);
}

/* ── Illustrative product visuals. Sample content only; nothing here is a real person or figure. ── */

function Frame({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <figure className="cursor-default select-none overflow-hidden rounded-3xl border border-line bg-surface p-5 shadow-[0_40px_90px_-50px_rgba(0,0,0,0.6)] sm:p-6">
      <figcaption className="mb-4 text-xs font-semibold uppercase tracking-[0.18em] text-muted">{label}</figcaption>
      {children}
    </figure>
  );
}

function DiscoverVisual() {
  const genres = ["House", "Techno", "Disco"];
  const bars = [6, 10, 14, 9, 16, 12, 7, 13, 18, 11, 8, 15, 10, 6, 12, 17, 9, 13, 7, 11];
  return (
    <Frame label="Creative profile · sample">
      <div>
        <div className="banner-placeholder -mx-5 h-20 sm:-mx-6" />
        <div>
          <div className="-mt-8 flex h-16 w-16 items-center justify-center rounded-xl border-4 border-surface bg-brand-soft text-lg font-bold text-brand">SC</div>
          <p className="mt-2 text-base font-semibold text-ink">Sample Creative</p>
          <p className="text-xs text-muted">DJ · Brussels · Available {nextSaturdayLabel()}</p>
          <div className="mt-3 flex flex-wrap gap-1.5">{genres.map((genre) => <span key={genre} className="rounded-full bg-surface-strong px-2.5 py-0.5 text-xs text-muted">{genre}</span>)}</div>
          <div className="mt-4 flex items-end gap-[3px]" aria-hidden="true">
            {bars.map((height, index) => <span key={index} className="w-1.5 rounded-full bg-brand/60" style={{ height }} />)}
            <span className="ml-2 text-xs text-muted">Featured clip · 0:30</span>
          </div>
          <dl className="mt-4 space-y-1.5 border-t border-line pt-3 text-xs">
            <div className="flex gap-2"><dt className="w-12 shrink-0 font-semibold text-ink">Brings</dt><dd className="text-muted">Two decks, mixer, headphones</dd></div>
            <div className="flex gap-2"><dt className="w-12 shrink-0 font-semibold text-ink">Needs</dt><dd className="text-muted">PA system, booth monitor</dd></div>
          </dl>
          <p className="mt-4 text-sm font-semibold text-brand">From {formatMoney(350)} per performance</p>
        </div>
      </div>
    </Frame>
  );
}

function BookingVisual() {
  const fees = calculateMarketplaceFees(500);
  const rows: [string, string][] = [["Creative's fee", formatMoney(fees.performanceFee)], [`Platform fee (${Math.round(fees.platformFeeRate * 100)}%)`, formatMoney(fees.platformFeeAmount)], ["Card processing (estimate)", formatMoney(fees.processorFeeEstimate)]];
  return (
    <Frame label="Booking request · example">
      <p className="text-lg font-semibold text-ink">Example booking at €500</p>
      <dl className="mt-4 space-y-3 text-sm">
        {rows.map(([label, value]) => <div key={label} className="flex justify-between"><dt className="text-muted">{label}</dt><dd className="font-medium text-ink">{value}</dd></div>)}
        <div className="flex justify-between border-t border-line pt-3 text-base"><dt className="font-semibold text-ink">You pay</dt><dd className="font-bold text-brand tabular-nums">{formatMoney(fees.totalChargeAmount)}</dd></div>
      </dl>
      <p className="mt-4 text-xs leading-5 text-muted">The creative receives the full {formatMoney(fees.performanceFee)}. Requesting puts a hold on your card for this amount; you&apos;re only charged if they accept.</p>
    </Frame>
  );
}

function CollabVisual() {
  return (
    <Frame label="Collaborate · example">
      <div className="space-y-3">
        <div className="max-w-[80%] rounded-2xl rounded-bl-sm bg-surface-strong px-4 py-2.5 text-sm text-ink">Loved your last EP. Want to co-write something in January?</div>
        <div className="ml-auto max-w-[80%] rounded-2xl rounded-br-sm bg-brand-fill px-4 py-2.5 text-sm text-on-brand">Yes! Split it 50/50?</div>
      </div>
      <dl className="mt-5 divide-y divide-line border-t border-line text-sm">
        {[["Flat fee", `${(P2P_PLATFORM_FEE_RATE * 100).toFixed(1)}% fee`], ["Milestones", `${(P2P_PLATFORM_FEE_RATE * 100).toFixed(1)}% fee`], ["50/50 split", "No fee"]].map(([name, fee]) => (
          <div key={name} className="flex justify-between py-2.5"><dt className="text-ink">{name}</dt><dd className="text-muted">{fee}</dd></div>
        ))}
      </dl>
    </Frame>
  );
}

function PayoutVisual() {
  const fees = calculateMarketplaceFees(500);
  const steps: [string, string][] = [
    ["The creative accepts", "The client's card is charged. The money is held, not paid out."],
    [`The event, ${nextSaturdayLabel()}`, "Either side can open a dispute while the money is still held."],
    ["1 to 7 days later", "The hold ends. Shorter once both sides have a few clean bookings."],
    [`${formatMoney(fees.performanceFee)} to your bank`, "Your full agreed fee, through Stripe. The platform fee was paid by the client."],
  ];
  return (
    <Frame label="Payout · example">
      <ol className="space-y-4">
        {steps.map(([title, detail], index) => (
          <li key={title} className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-3">
            <span className={`mt-0.5 flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold tabular-nums ${index === steps.length - 1 ? "bg-brand-fill text-on-brand" : "border border-line text-muted"}`}>{index + 1}</span>
            <div>
              <p className="text-sm font-semibold text-ink">{title}</p>
              <p className="mt-0.5 text-xs leading-5 text-muted">{detail}</p>
            </div>
          </li>
        ))}
      </ol>
    </Frame>
  );
}

/** An open call in the same shape as the real listing card, filled with sample content. */
function OpenCallSample() {
  const date = nextSaturdayLabel(new Date(new Date().setDate(new Date().getDate() + 14)));
  return (
    <figure className="cursor-default select-none overflow-hidden rounded-3xl border border-line bg-surface p-6 shadow-[0_40px_90px_-50px_rgba(0,0,0,0.6)]">
      <figcaption className="mb-4 text-xs font-semibold uppercase tracking-[0.18em] text-muted">Open call · sample</figcaption>
      <p className="text-xs font-medium text-muted">Sample venue</p>
      <p className="mt-1 text-xl font-semibold tracking-tight text-ink">Resident DJ for Friday nights</p>
      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted"><span>Antwerp</span><span>First night {date}</span><span>22:00 to 03:00</span></p>
      <div className="mt-4 flex flex-wrap gap-1.5">{["House", "Disco", "Afro house"].map((genre) => <span key={genre} className="rounded-full bg-surface-strong px-2.5 py-0.5 text-xs text-muted">{genre}</span>)}</div>
      <dl className="mt-5 grid gap-3 border-t border-line pt-4 text-sm sm:grid-cols-2">
        <div><dt className="text-xs font-semibold uppercase tracking-wider text-muted">Budget</dt><dd className="mt-1 font-semibold text-brand">{formatMoney(250)} to {formatMoney(400)} a night</dd></div>
        <div><dt className="text-xs font-semibold uppercase tracking-wider text-muted">On site</dt><dd className="mt-1 text-ink">Decks, mixer, PA</dd></div>
      </dl>
    </figure>
  );
}

const P2P_FEE_TEXT = `${(P2P_PLATFORM_FEE_RATE * 100).toFixed(1)}%`;

const STORY: StoryStep[] = [
  { eyebrow: "Discover", title: "Zero followers and no connections?", body: "Browse by role, genre, location, gear, dates and budget. Blind Scout hides ratings and reviews and shuffles the results every day, so new people get seen.", visual: <DiscoverVisual /> },
  { eyebrow: "Book", title: "Know exactly what you pay.", body: "See the full cost before you send a request, and check that the venue's gear covers the creative's setup, from backline and mics to projection. Pay in full, with a deposit or in milestones. Nothing is charged until the creative accepts.", visual: <BookingVisual /> },
  { eyebrow: "Collaborate", title: "Need a sound engineer or a camera operator by next Friday?", body: `Find other creatives and match when you're both interested. Then chat and agree a deal. Paid collaborations carry a ${P2P_FEE_TEXT} fee, and a 50/50 split is free.`, visual: <CollabVisual /> },
  { eyebrow: "Apply", title: "Drowning in DMs and ghosted emails?", body: "Clients and creatives post open calls for live shows, screenings, competitions and freelance work like mixing or a film shoot. Applying sends your profile, gear and portfolio in one go.", visual: <OpenCallSample />, link: { href: "/jobs", label: "See open calls" } },
  { eyebrow: "Get paid", title: "Your fee is safe before you start.", body: "The client pays when you accept, and the money is held until after the event. You receive your full agreed fee through Stripe within a week. If something goes wrong, either side can open a dispute.", visual: <PayoutVisual /> },
];

/** Live figures for the strip under the hero. The gear count is left out if the database can't be reached. */
async function platformFigures() {
  const gear = await prisma.equipmentItem.count({ where: { status: "active" } }).catch(() => null);
  return [
    { value: String(CATEGORY_GROUPS.reduce((n, g) => n + g.subcategories.length, 0)), label: "creative roles" },
    { value: String(GENRE_GROUPS.reduce((n, g) => n + g.subgenres.filter((s) => !s.isOther).length, 0)), label: "subgenres" },
    ...(gear ? [{ value: String(gear), label: "gear and software items" }] : []),
    { value: `${DEFAULT_PLATFORM_FEE_RATE * 100}%`, label: "platform fee, paid by the client" },
  ];
}

export default async function LandingPage() {
  const session = await auth();
  const isAuthenticated = Boolean(session?.user);
  const role = session?.user.role;
  const dashboardHref = getDashboardHref(role);
  const feePercent = DEFAULT_PLATFORM_FEE_RATE * 100;
  const processingText = `${(DEFAULT_PROCESSOR_PERCENT_RATE * 100).toFixed(1)}% + ${formatMoney(DEFAULT_PROCESSOR_FIXED_FEE)}`;
  const figures = await platformFigures();

  const faqs: { q: string; a: string }[] = [
    { q: "What if the creative doesn't turn up?", a: "Open a dispute before the payout is released. The money stays put while an administrator reviews what happened, and the result can be a full refund, a partial refund or no refund." },
    { q: "Can I cancel a booking?", a: "Before the creative accepts, your card is never charged and the hold is released. Once it's paid: more than 14 days before the event you get a full refund, 7 to 14 days refunds 50%, and under 7 days isn't refunded. If the creative cancels, you're refunded in full." },
    { q: "When do creatives get paid?", a: "After the event, once a hold has passed: 7 days for new accounts, 3 days once both sides have a few clean bookings, and 1 day for established accounts. Each booking shows its payout date and why." },
    ...(paymentsInTestMode() ? [{ q: "Is it live yet?", a: `${APP_NAME} is in beta. Profiles, open calls, chat and booking requests all work, but payments run on Stripe's test system, so no real money moves yet. We'll say so clearly when live payments open.` }] : []),
  ];

  return (
    <>
      <Navbar />
      <noscript><style>{".reveal{opacity:1;transform:none}"}</style></noscript>
      <main className="display-headings flex-1 overflow-x-clip">
        {/* ── Roles, right under the menu bar ───────────── */}
        <RoleMarquee roles={FEATURED_ROLES} />

        {/* ── Hero ───────────────────────────────────────── */}
        <section className="relative isolate flex min-h-[72vh] items-center overflow-hidden">
          <AmbientGlow className="hero-drift" />
          <div className="hero-fade mx-auto w-full max-w-5xl px-4 py-24 text-center sm:px-6 lg:px-8">
            <p className="mx-auto mb-6 inline-flex items-center gap-2 rounded-full border border-line bg-surface/70 px-4 py-1.5 text-xs font-medium text-muted backdrop-blur">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-accent" />
              {isAuthenticated ? "Welcome back" : paymentsInTestMode() ? "Beta: free to join. Payments are in test mode." : "Now in beta. Free to join."}
            </p>
            <h1 className="text-balance text-[2.5rem] leading-[1.05] font-extrabold tracking-tight text-ink sm:text-6xl lg:text-7xl">
              Tired of feeling invisible
              <span className="block text-brand">in your own city?</span>
            </h1>
            <p className="mx-auto mt-7 max-w-2xl text-lg leading-8 text-muted sm:text-xl">
              Find work, find collaborators, get booked and get paid. One place for independent creatives in music, film and visual media, and the people who hire them.
            </p>
            <div className="mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row sm:gap-4 [&>a]:w-full [&>a]:max-w-xs sm:[&>a]:w-auto">
              {role === "musician" ? (
                <>
                  <Button size="lg" asChild><Link href="/jobs"><Megaphone className="mr-2 h-5 w-5" />See open calls</Link></Button>
                  <Button size="lg" variant="outline" asChild><Link href={dashboardHref}><LayoutDashboard className="mr-2 h-5 w-5" />Go to dashboard</Link></Button>
                </>
              ) : role === "venue" ? (
                <>
                  <Button size="lg" asChild><Link href="/artists"><Search className="mr-2 h-5 w-5" />Browse talent</Link></Button>
                  <Button size="lg" variant="outline" asChild><Link href="/venue/jobs"><Megaphone className="mr-2 h-5 w-5" />Post an open call</Link></Button>
                </>
              ) : isAuthenticated ? (
                <>
                  <Button size="lg" asChild><Link href={dashboardHref}><LayoutDashboard className="mr-2 h-5 w-5" />Go to dashboard</Link></Button>
                  <Button size="lg" variant="outline" asChild><Link href="/artists"><Search className="mr-2 h-5 w-5" />Browse talent</Link></Button>
                </>
              ) : (
                <>
                  <Button size="lg" asChild><Link href="/register?role=musician"><Mic2 className="mr-2 h-5 w-5" />I&apos;m a creative</Link></Button>
                  <Button size="lg" variant="outline" asChild><Link href="/register?role=venue"><Users className="mr-2 h-5 w-5" />I&apos;m hiring</Link></Button>
                </>
              )}
            </div>
            {!isAuthenticated && <Link href="/artists" className="mt-8 inline-flex items-center gap-1.5 text-sm font-medium text-muted transition-colors hover:text-ink">Browse talent <ArrowRight className="h-4 w-4" /></Link>}
          </div>
        </section>

        {/* ── Figures ─────────────────────────────────────── */}
        <section aria-labelledby="figures-heading" className="border-y border-line bg-page-muted/40">
          <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
            <h2 id="figures-heading" className="text-center font-sans text-sm font-semibold tracking-normal text-muted">Opportunities for all, across music, film and visual media</h2>
            <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-8 text-center lg:grid-cols-4">
              {figures.map((figure) => (
                <div key={figure.label} className="flex flex-col-reverse">
                  <dt className="mt-1 text-sm text-muted">{figure.label}</dt>
                  <dd className="font-display text-4xl font-bold tracking-tight text-ink tabular-nums sm:text-5xl">{figure.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>


        {/* ── How it works ───────────────────────────────── */}
        <section className="py-20 sm:py-28">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <Reveal className="text-center"><h2 className="text-3xl font-bold tracking-tight text-ink sm:text-4xl">How it works</h2></Reveal>
            <div className="relative mt-16">
            <div aria-hidden="true" className="absolute left-[16%] right-[16%] top-7 hidden h-px bg-gradient-to-r from-transparent via-line-strong to-transparent md:block" />
            <ol className="grid gap-10 md:grid-cols-3">
              {[
                { title: "Make a profile, or post what you need", desc: "Creatives add their roles, genres, work and equipment list. Clients describe the venue or project, or post an open call." },
                { title: "Find each other", desc: "Clients browse talent and send booking requests. Creatives apply to open calls and match with each other. A chat opens with each request, shortlist or match." },
                { title: "Book it, do it, get paid", desc: "The card is charged when the creative accepts. Stripe holds the money until after the event, then the creative is paid." },
              ].map((item, index) => (
                <Reveal key={item.title} delay={index * 120} as="li" className="relative text-center">
                  <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-line bg-surface text-lg font-bold text-brand shadow-lg tabular-nums">{index + 1}</span>
                  <h3 className="mt-5 text-lg font-semibold text-ink">{item.title}</h3>
                  <p className="mx-auto mt-2 max-w-xs text-sm leading-6 text-muted">{item.desc}</p>
                </Reveal>
              ))}
            </ol>
            </div>
          </div>
        </section>

        {/* ── Scroll story ───────────────────────────────── */}
        <section className="border-y border-line bg-page-muted/40 py-16 sm:py-24">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <ScrollStory steps={STORY} />
          </div>
        </section>

        {/* ── Founding creatives ─────────────────────────── */}
        <section className="py-20 sm:py-28">
          <div className="mx-auto grid max-w-6xl gap-12 px-4 sm:px-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-20 lg:px-8">
            <Reveal>
              <h2 className="text-4xl font-bold tracking-tight text-ink sm:text-5xl xl:text-6xl">It&apos;s early. Here&apos;s the deal for joining now.</h2>
              <p className="mt-5 max-w-md text-lg leading-8 text-muted">{APP_NAME} is new, and it gets built around its first creatives.</p>
              {!isAuthenticated && (
                <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                  <Button size="lg" asChild><Link href="/register?role=musician"><Mic2 className="mr-2 h-5 w-5" />Join as a creative</Link></Button>
                  <Button size="lg" variant="outline" asChild><Link href="/register?role=venue"><Users className="mr-2 h-5 w-5" />Hire a creative</Link></Button>
                </div>
              )}
            </Reveal>
            <Reveal delay={120}>
              <dl className="divide-y divide-line border-y border-line">
                {[
                  { term: "Free to join, free to stay", detail: "No subscription and no sign-up fee for creatives." },
                  { term: "You keep your full rate", detail: "The platform fee is paid by the client, on top. Nothing comes out of what you quote." },
                  { term: "Your feedback goes straight to the builders", detail: "It's a small team, so what you tell us on the contact page shapes what gets built next." },
                  ...(paymentsInTestMode() ? [{ term: "Try everything before money is real", detail: "Payments run on Stripe's test system until launch, so you can rehearse a booking and a payout end to end." }] : []),
                ].map((row) => (
                  <div key={row.term} className="grid gap-1 py-5 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-6">
                    <dt className="font-semibold text-ink">{row.term}</dt>
                    <dd className="text-sm leading-6 text-muted">{row.detail}</dd>
                  </div>
                ))}
              </dl>
            </Reveal>
          </div>
        </section>

        {/* ── Pricing ────────────────────────────────────── */}
        <section id="pricing" className="py-20 sm:py-28">
          <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
            <Reveal className="mx-auto max-w-2xl text-center">
              <h2 className="text-3xl font-bold tracking-tight text-ink sm:text-5xl">Simple, honest pricing.</h2>
              <p className="mt-4 text-muted">No subscriptions. The fee is paid by whoever books.</p>
            </Reveal>
            <div className="mt-12 grid gap-4 md:grid-cols-3">
              {[
                { title: "Creatives", big: "Free", sub: "Nothing is taken from your rate", points: ["Profile, portfolio and equipment list", "Apply to open calls", "Receive 100% of your quoted fee"], cta: isAuthenticated ? "Go to dashboard" : "Join free", href: isAuthenticated ? dashboardHref : "/register?role=musician", primary: false },
                { title: "Bookings", big: `${feePercent}%`, sub: `+ card processing, about ${processingText}`, points: ["Added to the creative's rate, paid by the client", "Charged only when the creative accepts", "Full breakdown before you request"], cta: isAuthenticated ? "Browse talent" : "Hire a creative", href: isAuthenticated ? "/artists" : "/register?role=venue", primary: true },
                { title: "Collaborations", big: `${(P2P_PLATFORM_FEE_RATE * 100).toFixed(1)}%`, sub: "On paid deals between creatives", points: ["Lower fee than a booking", "50/50 splits are free", "Rates, milestones and chat in one place"], cta: "Collaboration fees", href: "/pricing#collaboration-fees", primary: false },
              ].map((plan, index) => (
                <Reveal key={plan.title} delay={index * 90}>
                  <div className={`flex h-full flex-col rounded-2xl border p-6 ${plan.primary ? "border-brand/60 bg-surface shadow-[0_30px_80px_-45px_var(--color-brand-fill)] ring-1 ring-brand/25" : "border-line bg-surface"}`}>
                    <p className="text-sm font-semibold text-muted">{plan.title}</p>
                    <p className="mt-2 text-5xl font-extrabold tracking-tight text-ink">{plan.big}</p>
                    <p className="mt-1 text-sm text-muted">{plan.sub}</p>
                    <ul className="mt-6 flex-1 space-y-3">
                      {plan.points.map((point) => <li key={point} className="flex items-start gap-2 text-sm text-muted"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand" />{point}</li>)}
                    </ul>
                    <Button className="mt-6 w-full" variant={plan.primary ? "default" : "outline"} asChild><Link href={plan.href}>{plan.cta}</Link></Button>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* ── FAQ ──────────────────────────────────────── */}
        <section className="pb-20 sm:pb-28">
          <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
            <Reveal><h2 className="text-3xl font-bold tracking-tight text-ink sm:text-4xl">Questions people ask first</h2></Reveal>
            <div className="mt-8 divide-y divide-line border-y border-line">
              {faqs.map((faq) => (
                <details key={faq.q} className="group py-5">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold text-ink [&::-webkit-details-marker]:hidden">
                    {faq.q}
                    <ChevronDown aria-hidden="true" className="h-5 w-5 shrink-0 text-muted transition-transform group-open:rotate-180" />
                  </summary>
                  <p className="mt-3 max-w-[65ch] text-sm leading-6 text-muted">{faq.a}</p>
                </details>
              ))}
            </div>
            <Link href="/pricing" className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:underline">Full pricing and refund details <ArrowRight className="h-4 w-4" /></Link>
          </div>
        </section>

        {/* ── CTA ────────────────────────────────────────── */}
        <section className="px-4 pb-20 sm:px-6 sm:pb-28 lg:px-8">
          <Reveal>
            <div className="relative isolate mx-auto max-w-5xl overflow-hidden rounded-3xl border border-line bg-surface px-6 py-16 text-center sm:px-12">
              <AmbientGlow />
              <div className="relative">
                <h2 className="text-4xl font-bold tracking-tight text-ink sm:text-6xl">Get booked, or book someone.</h2>
                <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row sm:gap-4 [&>a]:w-full [&>a]:max-w-xs sm:[&>a]:w-auto">
                  {isAuthenticated ? (
                    <>
                      <Button size="lg" asChild><Link href={dashboardHref}>Go to dashboard<ArrowRight className="ml-2 h-4 w-4" /></Link></Button>
                      <Button size="lg" variant="outline" asChild><Link href="/artists">Browse talent</Link></Button>
                    </>
                  ) : (
                    <>
                      <Button size="lg" asChild><Link href="/register?role=musician"><Mic2 className="mr-2 h-5 w-5" />Join as a creative</Link></Button>
                      <Button size="lg" variant="outline" asChild><Link href="/register?role=venue"><Users className="mr-2 h-5 w-5" />Hire a creative</Link></Button>
                    </>
                  )}
                </div>
              </div>
            </div>
          </Reveal>
        </section>
      </main>
      <Footer />
    </>
  );
}
