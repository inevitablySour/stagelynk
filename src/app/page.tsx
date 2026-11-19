import Link from "next/link";
import {
  ArrowRight, CalendarClock, CheckCircle2, ChevronDown, Handshake, LayoutDashboard, Mic2, Search, Settings,
  ShieldCheck, SlidersHorizontal, Speaker, Users, Wallet, Megaphone, MessageCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Navbar } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
import { Reveal } from "@/components/landing/reveal";
import { CountUp } from "@/components/landing/count-up";
import { SpotlightCard } from "@/components/landing/spotlight-card";
import { ScrollStory, type StoryStep } from "@/components/landing/scroll-story";
import { APP_NAME, CATEGORY_GROUPS, GENRE_GROUPS } from "@/config";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { calculateMarketplaceFees, formatMoney, DEFAULT_PLATFORM_FEE_RATE } from "@/lib/marketplace-fees";
import { P2P_PLATFORM_FEE_RATE } from "@/lib/p2p-fees";
import type { UserRole } from "@prisma/client";

function getDashboardHref(role?: UserRole) {
  if (role === "admin") return "/admin/equipment";
  return role === "venue" ? "/venue" : "/musician";
}

const ROLE_NAMES = CATEGORY_GROUPS.flatMap((group) => group.subcategories.map((sub) => sub.name));
const ROLE_COUNT = ROLE_NAMES.length;
const SUBGENRE_COUNT = GENRE_GROUPS.reduce((total, group) => total + group.subgenres.filter((s) => !s.isOther).length, 0);

/* ── Illustrative product visuals. Sample content only; nothing here is a real person or figure. ── */

function Frame({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="relative h-full overflow-hidden rounded-3xl border border-line bg-surface p-5 shadow-[0_40px_90px_-50px_rgba(0,0,0,0.6)] sm:p-6">
      <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-accent/15 blur-3xl" />
      <p className="relative mb-4 text-[11px] font-semibold uppercase tracking-[0.18em] text-muted">{label}</p>
      <div className="relative">{children}</div>
    </div>
  );
}

function DiscoverVisual() {
  const chips = ["DJ", "Electronic & Dance", "Brussels", "Available 14 Dec"];
  const rows = [["Sample Artist A", "DJ · House, Techno"], ["Sample Artist B", "Mixing Engineer · Electronic"], ["Sample Artist C", "Live Band · Indie Rock"]];
  return (
    <Frame label="Discover talent · sample">
      <div className="flex items-center gap-2 rounded-xl border border-line bg-page px-3 py-2.5 text-sm text-muted"><Search className="h-4 w-4" />Search by name, instrument or place</div>
      <div className="mt-3 flex flex-wrap gap-2">{chips.map((chip) => <span key={chip} className="rounded-full border border-brand/40 bg-brand-soft px-3 py-1 text-xs font-medium text-brand">{chip}</span>)}</div>
      <div className="mt-4 space-y-2.5">
        {rows.map(([name, meta], index) => (
          <div key={name} className="flex items-center gap-3 rounded-xl border border-line bg-page p-3" style={{ opacity: 1 - index * 0.18 }}>
            <div className="h-11 w-11 shrink-0 rounded-full bg-gradient-to-br from-brand to-accent" />
            <div className="min-w-0"><p className="truncate text-sm font-semibold text-ink">{name}</p><p className="truncate text-xs text-muted">{meta}</p></div>
            <span className="ml-auto shrink-0 rounded-full bg-surface-strong px-2.5 py-1 text-[11px] text-muted">View</span>
          </div>
        ))}
      </div>
    </Frame>
  );
}

function BookingVisual() {
  const fees = calculateMarketplaceFees(500);
  const rows: [string, string][] = [["Artist fee", formatMoney(fees.performanceFee)], [`Platform fee (${Math.round(fees.platformFeeRate * 100)}%)`, formatMoney(fees.platformFeeAmount)], ["Card processing (estimate)", formatMoney(fees.processorFeeEstimate)]];
  return (
    <Frame label="Booking request · example">
      <p className="text-lg font-semibold text-ink">Example booking at €500</p>
      <dl className="mt-4 space-y-3 text-sm">
        {rows.map(([label, value]) => <div key={label} className="flex justify-between"><dt className="text-muted">{label}</dt><dd className="font-medium text-ink">{value}</dd></div>)}
        <div className="flex justify-between border-t border-line pt-3 text-base"><dt className="font-semibold text-ink">Held on the card</dt><dd className="font-bold text-accent">{formatMoney(fees.totalChargeAmount)}</dd></div>
      </dl>
      <p className="mt-4 rounded-xl bg-surface-strong p-3 text-xs leading-5 text-muted">The artist receives the full {formatMoney(fees.performanceFee)}. You see the whole breakdown before anything is held.</p>
    </Frame>
  );
}

function CollabVisual() {
  return (
    <Frame label="Collaborate · example">
      <div className="space-y-3">
        <div className="max-w-[80%] rounded-2xl rounded-bl-sm bg-surface-strong px-4 py-2.5 text-sm text-ink">Loved your last EP. Want to co-write something in January?</div>
        <div className="ml-auto max-w-[80%] rounded-2xl rounded-br-sm bg-brand px-4 py-2.5 text-sm text-surface">Yes! Split it 50/50?</div>
      </div>
      <div className="mt-5 grid grid-cols-3 gap-2 text-center text-xs">
        {[["Day / hourly rate", `${(P2P_PLATFORM_FEE_RATE * 100).toFixed(1)}% fee`], ["Milestones", `${(P2P_PLATFORM_FEE_RATE * 100).toFixed(1)}% fee`], ["50/50 split", "No fee"]].map(([name, fee]) => (
          <div key={name} className="rounded-xl border border-line bg-page p-3"><p className="font-semibold text-ink">{name}</p><p className="mt-1 text-muted">{fee}</p></div>
        ))}
      </div>
    </Frame>
  );
}

function PayoutVisual() {
  const steps = [["Booking accepted", "Card charged"], ["Event takes place", "Funds held by us"], ["Marked complete", "Payout released after a short clearance"]];
  return (
    <Frame label="How money moves">
      <ol className="space-y-5">
        {steps.map(([title, sub], index) => (
          <li key={title} className="flex gap-4">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand text-sm font-bold text-surface">{index + 1}</span>
            <div><p className="font-semibold text-ink">{title}</p><p className="text-sm text-muted">{sub}</p></div>
          </li>
        ))}
      </ol>
      <p className="mt-6 flex items-center gap-2 text-sm text-muted"><ShieldCheck className="h-4 w-4 text-brand" />Disputes are reviewed by an administrator.</p>
    </Frame>
  );
}

const STORY: StoryStep[] = [
  { eyebrow: "Discover", title: "Find the right person, fast.", body: "Browse a random mix of creatives, then narrow by role, genre, place, equipment, availability and budget. The two-step Category and Genre filters keep a big taxonomy easy to navigate.", visual: <DiscoverVisual /> },
  { eyebrow: "Book", title: "Know exactly what you pay.", body: "Request a booking with the full cost breakdown up front. Choose to pay in full, with a deposit, or by milestone. Your card is only charged if the artist accepts.", visual: <BookingVisual /> },
  { eyebrow: "Collaborate", title: "Creatives work with creatives.", body: "Match with other artists, chat, and agree a deal directly. Cash deals carry a reduced fee, and a 50/50 split costs nothing.", visual: <CollabVisual /> },
  { eyebrow: "Get paid", title: "Payments held, then released.", body: "Funds are held until after the event, then paid out to the artist through Stripe. If something goes wrong, either side can open a dispute.", visual: <PayoutVisual /> },
];

export default async function LandingPage() {
  const [session, gearCount] = await Promise.all([
    auth(),
    prisma.equipmentItem.count({ where: { status: "active" } }).catch(() => 0),
  ]);
  const isAuthenticated = Boolean(session?.user);
  const dashboardHref = getDashboardHref(session?.user.role);
  const feePercent = DEFAULT_PLATFORM_FEE_RATE * 100;

  const facts: { value: number; decimals?: number; prefix?: string; suffix?: string; label: string; note: string }[] = [
    { value: ROLE_COUNT, label: "creative roles", note: "From mixing engineers to animators" },
    { value: SUBGENRE_COUNT, label: "subgenres", note: "Across nine broad genres" },
    ...(gearCount > 0 ? [{ value: gearCount, label: "gear & software items", note: "In the technical rider catalog" }] : []),
    { value: feePercent, decimals: 0, suffix: "%", label: "platform fee", note: "Paid by the client, on top" },
  ];

  const bento = [
    { icon: SlidersHorizontal, title: "Filters that fit creative work", text: "Category and genre pickers, rates with sensible leeway, availability and equipment, all in one search.", wide: true },
    { icon: Speaker, title: "A real technical rider", text: "Pick from a catalog of hardware and software. Venues see at a glance what they can cover.", wide: false },
    { icon: Megaphone, title: "Open calls from both sides", text: "Venues and clients post gigs. Artists post calls for other artists. Apply with your profile and a chat opens.", wide: false },
    { icon: Wallet, title: "Pay the way that suits the job", text: "Full sum, a deposit with the balance before the event, or milestones released as work is approved.", wide: true },
    { icon: Handshake, title: "Collaborate directly", text: "Match with other creatives, agree rates or splits, and keep it all in one place.", wide: false },
    { icon: MessageCircle, title: "Chat built in", text: "Talk to applicants and collaborators without leaving the platform. Applications arrive as a chat with the applicant's profile attached.", wide: true },
  ];

  return (
    <>
      <Navbar />
      <noscript><style>{".reveal{opacity:1;transform:none}"}</style></noscript>
      <main className="flex-1 overflow-x-clip">
        {/* ── Hero ───────────────────────────────────────── */}
        <section className="relative isolate flex min-h-[88vh] items-center overflow-hidden">
          <div aria-hidden="true" className="hero-drift absolute -top-32 left-1/2 -z-10 h-[620px] w-[620px] -translate-x-1/2 rounded-full bg-accent/20 blur-[120px]" />
          <div aria-hidden="true" className="hero-drift absolute -bottom-40 -left-32 -z-10 h-[460px] w-[460px] rounded-full bg-brand/20 blur-[110px]" />
          <div className="hero-fade mx-auto w-full max-w-5xl px-4 py-24 text-center sm:px-6 lg:px-8">
            <p className="mx-auto mb-6 inline-flex items-center gap-2 rounded-full border border-line bg-surface/70 px-4 py-1.5 text-xs font-medium text-muted backdrop-blur">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />
              {isAuthenticated ? "Welcome back" : "Now in beta. Free to join."}
            </p>
            <h1 className="text-5xl font-extrabold tracking-tight text-ink sm:text-7xl lg:text-8xl">
              Book creative talent.
              <br />
              <span className="bg-gradient-to-r from-brand via-accent to-brand bg-clip-text text-transparent">Get discovered.</span>
            </h1>
            <p className="mx-auto mt-7 max-w-2xl text-lg leading-8 text-muted sm:text-xl">
              {APP_NAME} connects musicians, DJs, filmmakers, animators and other creatives with the venues, studios and clients who need them, and with each other.
            </p>
            <div className="mt-10 flex flex-col items-center justify-center gap-4 sm:flex-row">
              {isAuthenticated ? (
                <>
                  <Button size="lg" asChild><Link href={dashboardHref}><LayoutDashboard className="mr-2 h-5 w-5" />Go to dashboard</Link></Button>
                  <Button size="lg" variant="outline" asChild><Link href="/settings"><Settings className="mr-2 h-5 w-5" />Account settings</Link></Button>
                </>
              ) : (
                <>
                  <Button size="lg" asChild><Link href="/register"><Mic2 className="mr-2 h-5 w-5" />I&apos;m a creative</Link></Button>
                  <Button size="lg" variant="outline" asChild><Link href="/register"><Users className="mr-2 h-5 w-5" />I&apos;m hiring</Link></Button>
                </>
              )}
            </div>
            <Link href="/artists" className="mt-8 inline-flex items-center gap-1.5 text-sm font-medium text-muted transition-colors hover:text-ink">Browse talent <ArrowRight className="h-4 w-4" /></Link>
          </div>
          <ChevronDown aria-hidden="true" className="absolute bottom-6 left-1/2 h-6 w-6 -translate-x-1/2 animate-bounce text-muted" />
        </section>

        {/* ── Roles marquee ──────────────────────────────── */}
        <section aria-label="Creative roles on the platform" className="marquee border-y border-line bg-page-muted/60 py-5">
          <div className="overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_12%,black_88%,transparent)]">
            <div className="marquee-track flex w-max gap-3">
              {[...ROLE_NAMES, ...ROLE_NAMES].map((name, index) => (
                <span key={`${name}-${index}`} aria-hidden={index >= ROLE_NAMES.length} className="whitespace-nowrap rounded-full border border-line bg-surface px-4 py-2 text-sm text-muted">{name}</span>
              ))}
            </div>
          </div>
        </section>

        {/* ── Facts ──────────────────────────────────────── */}
        <section className="py-20 sm:py-28">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <Reveal className="mx-auto max-w-2xl text-center">
              <p className="eyebrow mb-3">Built for creative work</p>
              <h2 className="text-3xl font-bold tracking-tight text-ink sm:text-5xl">Made for how creatives actually get hired.</h2>
            </Reveal>
            <div className="mt-14 grid grid-cols-2 gap-x-6 gap-y-10 lg:grid-cols-4">
              {facts.map((fact, index) => (
                <Reveal key={fact.label} delay={index * 90} className="text-center">
                  <div className="bg-gradient-to-b from-ink to-muted bg-clip-text text-5xl font-extrabold tracking-tight text-transparent sm:text-6xl">
                    <CountUp to={fact.value} decimals={fact.decimals} prefix={fact.prefix} suffix={fact.suffix} />
                  </div>
                  <p className="mt-2 text-sm font-semibold text-ink">{fact.label}</p>
                  <p className="mt-1 text-xs text-muted">{fact.note}</p>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* ── Scroll story ───────────────────────────────── */}
        <section className="border-y border-line bg-page-muted/40 py-16 sm:py-24">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <ScrollStory steps={STORY} />
          </div>
        </section>

        {/* ── Bento ──────────────────────────────────────── */}
        <section className="py-20 sm:py-28">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <Reveal className="mx-auto max-w-2xl text-center">
              <p className="eyebrow mb-3">Everything in one place</p>
              <h2 className="text-3xl font-bold tracking-tight text-ink sm:text-5xl">From first search to final payment.</h2>
            </Reveal>
            <div className="mt-14 grid gap-4 md:grid-cols-3">
              {bento.map((item, index) => (
                <Reveal key={item.title} delay={(index % 3) * 80} className={item.wide ? "md:col-span-2" : ""}>
                  <SpotlightCard className="h-full">
                    <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent/15 text-accent"><item.icon className="h-5 w-5" /></span>
                    <h3 className="mt-5 text-lg font-semibold text-ink">{item.title}</h3>
                    <p className="mt-2 max-w-md text-sm leading-6 text-muted">{item.text}</p>
                  </SpotlightCard>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* ── How it works ───────────────────────────────── */}
        <section className="border-y border-line bg-page-muted/40 py-20 sm:py-28">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <Reveal className="text-center"><h2 className="text-3xl font-bold tracking-tight text-ink sm:text-5xl">How it works</h2></Reveal>
            <div className="relative mt-16 grid gap-10 md:grid-cols-3">
              <div aria-hidden="true" className="absolute left-[16%] right-[16%] top-7 hidden h-px bg-gradient-to-r from-transparent via-line-strong to-transparent md:block" />
              {[
                { icon: CalendarClock, title: "Create your profile", desc: "Creatives add their roles, genres, work and rider. Clients describe their venue or project." },
                { icon: Search, title: "Discover and connect", desc: "Search talent, post an open call, or apply to one. Chats open as soon as there's interest." },
                { icon: CheckCircle2, title: "Book and deliver", desc: "Confirm the booking, do the work, get paid. Reviews help the next person decide." },
              ].map((item, index) => (
                <Reveal key={item.title} delay={index * 120} className="relative text-center">
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-line bg-surface text-brand shadow-lg"><item.icon className="h-6 w-6" /></div>
                  <h3 className="mt-5 text-lg font-semibold text-ink">{item.title}</h3>
                  <p className="mx-auto mt-2 max-w-xs text-sm leading-6 text-muted">{item.desc}</p>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* ── Pricing ────────────────────────────────────── */}
        <section id="pricing" className="py-20 sm:py-28">
          <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
            <Reveal className="mx-auto max-w-2xl text-center">
              <h2 className="text-3xl font-bold tracking-tight text-ink sm:text-5xl">Simple, honest pricing.</h2>
              <p className="mt-4 text-muted">Creatives join free. No subscriptions. {APP_NAME} earns a fee on bookings, paid by the client on top of the creative&apos;s rate.</p>
            </Reveal>
            <div className="mt-12 grid gap-4 md:grid-cols-3">
              {[
                { title: "Creatives", big: "Free", points: ["Profile, portfolio and technical rider", "Apply to open calls", "Receive 100% of your quoted fee"], cta: isAuthenticated ? "Go to dashboard" : "Join free", href: isAuthenticated ? dashboardHref : "/register", primary: false },
                { title: "Bookings", big: `${feePercent}%`, points: ["Added to the creative's rate, paid by the client", "Card processing shown separately", "Full breakdown before you confirm"], cta: "See pricing", href: "/pricing", primary: true },
                { title: "Collaborations", big: `${(P2P_PLATFORM_FEE_RATE * 100).toFixed(1)}%`, points: ["Reduced fee on cash deals between creatives", "50/50 splits are free", "Rates, milestones and chat in one place"], cta: "How it works", href: "/pricing", primary: false },
              ].map((plan, index) => (
                <Reveal key={plan.title} delay={index * 90}>
                  <div className={`flex h-full flex-col rounded-2xl border p-6 ${plan.primary ? "border-accent/50 bg-surface shadow-[0_30px_80px_-50px_rgba(255,139,61,0.5)]" : "border-line bg-surface"}`}>
                    <p className="text-sm font-semibold text-muted">{plan.title}</p>
                    <p className="mt-2 text-5xl font-extrabold tracking-tight text-ink">{plan.big}</p>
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

        {/* ── CTA ────────────────────────────────────────── */}
        <section className="px-4 pb-24 sm:px-6 lg:px-8">
          <Reveal>
            <div className="relative mx-auto max-w-5xl overflow-hidden rounded-3xl border border-line bg-surface px-6 py-16 text-center sm:px-12">
              <div aria-hidden="true" className="float-slow pointer-events-none absolute -left-20 -top-20 h-72 w-72 rounded-full bg-brand/25 blur-3xl" />
              <div aria-hidden="true" className="float-slow pointer-events-none absolute -bottom-24 -right-16 h-72 w-72 rounded-full bg-accent/25 blur-3xl" />
              <div className="relative">
                <h2 className="text-3xl font-bold tracking-tight text-ink sm:text-5xl">Ready to get started?</h2>
                <p className="mx-auto mt-4 max-w-xl text-muted">Set up a profile in a few minutes, or post what you need and let creatives come to you.</p>
                <div className="mt-8 flex flex-col items-center justify-center gap-4 sm:flex-row">
                  <Button size="lg" asChild><Link href={isAuthenticated ? dashboardHref : "/register"}>{isAuthenticated ? "Go to dashboard" : "Sign up free"}<ArrowRight className="ml-2 h-4 w-4" /></Link></Button>
                  <Button size="lg" variant="outline" asChild><Link href="/artists">Browse talent</Link></Button>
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
