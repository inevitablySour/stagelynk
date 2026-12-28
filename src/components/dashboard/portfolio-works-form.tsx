"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, MessageSquareQuote, Plus, Star, X } from "lucide-react";
import { useFormSaveBar } from "@/components/common/save-bar";
import { GenreTagPicker } from "@/components/common/genre-tag-picker";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { MAX_PORTFOLIO_WORKS } from "@/lib/portfolio";
import { FILM_FORMATS } from "@/lib/film-formats";
import { MAX_MEDIA_INPUT, MEDIA_PROVIDER_LABELS, isBandcampPageWithoutId, mediaLinkProblem, parseMediaUrl } from "@/lib/media-embed";

export interface WorkDraft {
  id?: string; url: string; title: string; description: string; year: string; role: string; featured: boolean; genreSlugs: string[]; formatSlugs: string[];
}

export const emptyWork = (): WorkDraft => ({ url: "", title: "", description: "", year: "", role: "", featured: false, genreSlugs: [], formatSlugs: [] });

export function PortfolioWorksForm({ initial }: { initial: WorkDraft[] }) {
  const [items, setItems] = useState<WorkDraft[]>(initial);
  const update = (index: number, patch: Partial<WorkDraft>) => setItems((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  const move = (index: number, by: -1 | 1) => setItems((prev) => {
    const target = index + by;
    if (target < 0 || target >= prev.length) return prev;
    const next = [...prev];
    [next[index], next[target]] = [next[target], next[index]];
    return next;
  });

  useFormSaveBar("portfolio-works", items, async (value) => {
    const works = value.filter((w) => w.url.trim());
    const bad = works.find((w) => !parseMediaUrl(w.url));
    if (bad) return `Work "${bad.title || bad.url.slice(0, 60)}": ${mediaLinkProblem(bad.url)}`;
    const res = await fetch("/api/musicians/me/portfolio", {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ works: works.map((w) => ({ id: w.id, url: w.url.trim(), title: w.title.trim(), description: w.description.trim(), year: w.year ? Number(w.year) : null, role: w.role.trim(), featured: w.featured, genreSlugs: w.genreSlugs, formatSlugs: w.formatSlugs })) }),
    });
    const json = await res.json();
    if (!json.success) return json.message ?? "Unable to save your portfolio.";
    setItems(json.data.map((w: any) => ({ id: w.id, url: w.url, title: w.title, description: w.description, year: w.year ? String(w.year) : "", role: w.role, featured: w.featured, genreSlugs: w.genreSlugs, formatSlugs: w.formatSlugs })));
    return null;
  }, setItems);

  return (
    <Card id="media" className="mt-6 scroll-mt-6">
      <CardHeader>
        <CardTitle>Portfolio works</CardTitle>
        <CardDescription>
          Add films, videos and listening links. Each plays right on your profile. Give every work a title and description, tag it with genres and film formats so people can find it in search, and star the ones you want shown first. Works with YouTube (public or unlisted), Vimeo, SoundCloud, Mixcloud, Bandcamp, Apple Music and Audiomack. For Bandcamp, paste the embed code from Share / Embed on the release page. You host the media on your own account; we only keep the link.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {items.map((item, index) => {
          const media = parseMediaUrl(item.url);
          return (
            <div key={item.id ?? `new-${index}`} className="space-y-3 rounded-xl border border-line p-3">
              <div className="flex flex-wrap gap-2">
                <Input aria-label={`Work ${index + 1} link`} type="text" inputMode="url" autoComplete="off" spellCheck={false} maxLength={MAX_MEDIA_INPUT} placeholder="https://vimeo.com/… or Bandcamp embed code" value={item.url} onChange={(e) => update(index, { url: e.target.value })} className="min-w-[220px] flex-1" />
                <Button type="button" variant={item.featured ? "default" : "outline"} size="icon" aria-pressed={item.featured} aria-label={item.featured ? "Unfeature" : "Feature this work"} onClick={() => update(index, { featured: !item.featured })}><Star className={`h-4 w-4 ${item.featured ? "fill-current" : ""}`} /></Button>
                <Button type="button" variant="outline" size="icon" aria-label="Move up" disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp className="h-4 w-4" /></Button>
                <Button type="button" variant="outline" size="icon" aria-label="Move down" disabled={index === items.length - 1} onClick={() => move(index, 1)}><ArrowDown className="h-4 w-4" /></Button>
                <Button type="button" variant="outline" size="icon" aria-label="Remove work" onClick={() => setItems((prev) => prev.filter((_, i) => i !== index))}><X className="h-4 w-4" /></Button>
              </div>
              {item.url.trim() && <p className={`text-xs ${media ? "text-emerald-700 dark:text-emerald-400" : isBandcampPageWithoutId(item.url) ? "text-amber-700 dark:text-amber-300" : "text-red-700 dark:text-red-300"}`}>{media ? `${MEDIA_PROVIDER_LABELS[media.provider]} ${media.provider === "bandcamp" ? "player" : "link"} recognised` : mediaLinkProblem(item.url)}</p>}
              {item.id && <Link href={`/creative/endorsements?work=${item.id}#ask`} className="inline-flex items-center gap-1.5 text-xs font-medium text-brand underline-offset-2 hover:underline"><MessageSquareQuote className="h-3.5 w-3.5" aria-hidden />Ask someone to endorse this work</Link>}
              <div className="grid gap-2 sm:grid-cols-[1fr_90px_1fr]">
                <Input aria-label={`Work ${index + 1} title`} placeholder="Title" maxLength={100} value={item.title} onChange={(e) => update(index, { title: e.target.value })} />
                <Input aria-label={`Work ${index + 1} year`} type="number" placeholder="Year" min={1950} max={new Date().getFullYear() + 1} value={item.year} onChange={(e) => update(index, { year: e.target.value })} />
                <Input aria-label={`Work ${index + 1} role`} placeholder="Your role (e.g. Director, Producer)" maxLength={80} value={item.role} onChange={(e) => update(index, { role: e.target.value })} />
              </div>
              <textarea aria-label={`Work ${index + 1} description`} placeholder="What is this work? (optional)" maxLength={600} value={item.description} onChange={(e) => update(index, { description: e.target.value })} className="min-h-16 w-full rounded-lg border border-field bg-sand-50 px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wine-500" />
              <div>
                <p className="mb-1.5 text-xs font-medium text-muted">Film &amp; video format</p>
                <div className="flex flex-wrap gap-1.5">
                  {FILM_FORMATS.map((f) => {
                    const on = item.formatSlugs.includes(f.slug);
                    return (
                      <button key={f.slug} type="button" aria-pressed={on} disabled={!on && item.formatSlugs.length >= 6}
                        onClick={() => update(index, { formatSlugs: on ? item.formatSlugs.filter((s) => s !== f.slug) : [...item.formatSlugs, f.slug] })}
                        className={`rounded-full border px-2.5 py-0.5 text-xs transition-colors ${on ? "border-brand bg-brand-fill text-on-brand" : "border-line text-muted hover:text-ink"}`}>{f.label}</button>
                    );
                  })}
                </div>
              </div>
              <div>
                <p className="mb-1.5 text-xs font-medium text-muted">Genres</p>
                <GenreTagPicker value={item.genreSlugs} onChange={(genreSlugs) => update(index, { genreSlugs })} />
              </div>
            </div>
          );
        })}
        {items.length < MAX_PORTFOLIO_WORKS && (
          <Button type="button" variant="outline" onClick={() => setItems((prev) => [...prev, emptyWork()])}><Plus className="mr-2 h-4 w-4" />Add a work</Button>
        )}
        <p className="text-xs text-muted">Featured works show first, then the rest in the order above. Tip: private YouTube videos can&apos;t be played by visitors. Set the video to Unlisted instead.</p>
      </CardContent>
    </Card>
  );
}
