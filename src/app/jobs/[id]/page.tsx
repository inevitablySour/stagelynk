import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarDays, Clock, MapPin } from "lucide-react";
import { Navbar } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
import { ShareButton } from "@/components/common/share-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { prisma } from "@/lib/db";
import { openCallInclude, serializeCall } from "@/lib/open-calls";
import { isCallOpen } from "@/lib/open-call-utils";
import { formatMoney } from "@/lib/marketplace-fees";
import { siteUrl } from "@/lib/site-url";
import { APP_NAME } from "@/config";
import { auth } from "@/lib/auth";

async function loadCall(id: string) {
  const listing = await prisma.jobListing.findFirst({ where: { id, status: "published", venue: { user: { deletedAt: null } } }, include: openCallInclude });
  return listing ? { listing, call: serializeCall(listing, { forPublicDisplay: true }) } : null;
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const found = await loadCall(id);
  if (!found) return { title: "Open call" };
  const { call } = found;
  const description = [call.venueName, call.location, call.eventDate].filter(Boolean).join(" · ") + (call.description ? ` — ${call.description.slice(0, 140)}` : "");
  return {
    title: call.title, description,
    alternates: { canonical: siteUrl(`/jobs/${id}`) },
    openGraph: { title: `${call.title} | ${APP_NAME}`, description, url: siteUrl(`/jobs/${id}`), type: "article", siteName: APP_NAME, images: (call.venueBanner ?? call.venueImage)?.startsWith("http") ? [(call.venueBanner ?? call.venueImage)!] : undefined },
    twitter: { card: "summary", title: call.title, description },
  };
}

export default async function OpenCallPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const found = await loadCall(id);
  if (!found) notFound();
  const { listing, call } = found;
  const open = isCallOpen(listing);
  const session = await auth();
  const viewerRole = session?.user?.role;
  // Where a creative lands after signing up or logging in: the application form for this call.
  const applyPath = `/creative/jobs?apply=${encodeURIComponent(id)}`;
  const budget = call.hideBudget || (call.budgetMin <= 0 && call.budgetMax <= 0) ? "Discuss with client" : `${formatMoney(call.budgetMin, call.currency)} – ${formatMoney(call.budgetMax, call.currency)}`;

  return (
    <>
      <Navbar />
      <main className="flex-1 bg-page">
        {call.venueBanner && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={call.venueBanner} alt="" decoding="async" className="h-40 w-full object-cover sm:h-56" />
        )}
        <article className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
          <p className="eyebrow mb-3">Open call</p>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-3xl font-bold tracking-tight text-ink sm:text-4xl">{call.title}</h1>
              <p className="mt-2 flex items-center gap-2 text-muted">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {call.venueImage && <img src={call.venueImage} alt="" loading="lazy" decoding="async" className="h-8 w-8 rounded-full object-cover" />}
                {call.externalVenueName || call.venueName}
              </p>
            </div>
            <ShareButton path={call.shareUrl} title={call.title} text={`${call.title} on ${APP_NAME}`} label="Share open call" />
          </div>
          <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted">
            {call.location && <span className="inline-flex items-center gap-1.5"><MapPin className="h-4 w-4" />{call.location}</span>}
            {call.eventDate && <span className="inline-flex items-center gap-1.5"><CalendarDays className="h-4 w-4" />{call.eventDate}</span>}
            {call.startTime && <span className="inline-flex items-center gap-1.5"><Clock className="h-4 w-4" />{call.startTime}{call.endTime ? `–${call.endTime}` : ""}</span>}
            <span>{budget}</span>
          </div>
          {call.genres.length > 0 && <div className="mt-4 flex flex-wrap gap-1.5">{call.genres.map((g) => <Badge key={g} variant="secondary">{g}</Badge>)}</div>}
          {call.description && <p className="mt-6 whitespace-pre-line leading-7 text-muted">{call.description}</p>}
          {call.slots.length > 0 && (
            <section className="mt-8">
              <h2 className="text-lg font-semibold text-ink">Slots</h2>
              <ul className="mt-3 space-y-2">
                {call.slots.map((slot) => (
                  <li key={slot.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm">
                    <span>{slot.label}{slot.startTime ? <span className="text-muted"> · {slot.startTime}{slot.endTime ? `–${slot.endTime}` : ""}</span> : null}</span>
                    {slot.filled && <Badge variant="secondary">Filled</Badge>}
                  </li>
                ))}
              </ul>
            </section>
          )}
          <div className="mt-10">
            {!open ? (
              <p className="rounded-xl border border-line bg-surface px-4 py-3 text-sm text-muted">This call is no longer accepting applications.</p>
            ) : viewerRole === "musician" ? (
              <Button asChild size="lg"><Link href={applyPath}>Apply now</Link></Button>
            ) : viewerRole ? (
              <p className="rounded-xl border border-line bg-surface px-4 py-3 text-sm text-muted">You&apos;re signed in as a client. Only creatives can apply to open calls.</p>
            ) : (
              <section aria-labelledby="apply-heading" className="rounded-2xl border border-brand/30 bg-surface p-5 sm:p-6">
                <h2 id="apply-heading" className="text-xl font-semibold text-ink">Want this one?</h2>
                <p className="mt-1.5 text-sm leading-6 text-muted">Create a free creative account and you&apos;ll go straight to the application. Your profile, gear and portfolio are sent with it, and {APP_NAME} takes nothing from your fee.</p>
                <div className="mt-5 flex flex-col gap-3 sm:flex-row">
                  <Button asChild size="lg"><Link href={`/register?role=musician&callbackUrl=${encodeURIComponent(applyPath)}`}>Sign up to apply</Link></Button>
                  <Button asChild size="lg" variant="outline"><Link href={`/login?callbackUrl=${encodeURIComponent(applyPath)}`}>I already have an account</Link></Button>
                </div>
              </section>
            )}
          </div>
        </article>
      </main>
      <Footer />
    </>
  );
}
