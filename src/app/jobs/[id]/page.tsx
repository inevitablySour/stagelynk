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
  const budget = call.hideBudget || (call.budgetMin <= 0 && call.budgetMax <= 0) ? "Discuss with client" : `${formatMoney(call.budgetMin, call.currency)} – ${formatMoney(call.budgetMax, call.currency)}`;

  return (
    <>
      <Navbar />
      <main className="flex-1 bg-page">
        {call.venueBanner && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={call.venueBanner} alt="" className="h-40 w-full object-cover sm:h-56" />
        )}
        <article className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
          <p className="eyebrow mb-3">Open call</p>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-3xl font-bold tracking-tight text-ink sm:text-4xl">{call.title}</h1>
              <p className="mt-2 flex items-center gap-2 text-muted">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {call.venueImage && <img src={call.venueImage} alt="" className="h-8 w-8 rounded-full object-cover" />}
                {call.externalVenueName || call.venueName}
              </p>
            </div>
            <ShareButton path={`/jobs/${id}`} title={call.title} text={`${call.title} on ${APP_NAME}`} label="Share open call" />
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
            {open ? (
              <Button asChild size="lg"><Link href={`/login?callbackUrl=${encodeURIComponent("/musician/jobs")}`}>Log in to apply</Link></Button>
            ) : (
              <p className="rounded-xl border border-line bg-surface px-4 py-3 text-sm text-muted">This call is no longer accepting applications.</p>
            )}
            <p className="mt-3 text-xs text-muted">New here? <Link href="/register" className="underline">Join {APP_NAME}</Link> to apply.</p>
          </div>
        </article>
      </main>
      <Footer />
    </>
  );
}
