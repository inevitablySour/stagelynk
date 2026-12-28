"use client";

import { useEffect, useState } from "react";
import { JobListings, type PublicJobListing } from "@/components/jobs/job-listings";
import { Input } from "@/components/ui/input";
import { SlidersHorizontal } from "lucide-react";
import { HierarchicalPicker } from "@/components/common/hierarchical-picker";
import { GENRE_GROUPS } from "@/config";

const GENRE_PICKER_GROUPS = GENRE_GROUPS.map((g) => ({
  id: g.slug, name: g.name, children: g.subgenres.map((s) => ({ id: s.slug, name: s.name })),
}));

export function OpenCallFeed({ initial, canMatch = false, excludedIds = [], onApply, ctaLabel = "Sign up to apply", ctaHref = "/register" }: {
  initial: PublicJobListing[]; canMatch?: boolean; excludedIds?: string[];
  onApply?: (id: string, job?: PublicJobListing) => void; ctaLabel?: string; ctaHref?: string;
}) {
  const [jobs, setJobs] = useState(initial);
  const [query, setQuery] = useState("");
  const [genreGroup, setGenreGroup] = useState<string | null>(null);
  const [genre, setGenre] = useState("");
  const [minBudget, setMinBudget] = useState("");
  const [maxBudget, setMaxBudget] = useState("");
  const [technicalFit, setTechnicalFit] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  // Phones: the filters other than search fold away so the calls are on the first screen.
  const [showFilters, setShowFilters] = useState(false);
  const activeFilters = [minBudget, maxBudget, genreGroup ?? genre, technicalFit ? "on" : ""].filter(Boolean).length;
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true); setError("");
      try {
        const params = new URLSearchParams();
        if (query) params.set("q", query);
        if (genre) params.set("genre", genre);
        if (minBudget) params.set("minBudget", minBudget);
        if (maxBudget) params.set("maxBudget", maxBudget);
        if (technicalFit) params.set("technicalFit", "true");
        const response = await fetch(`/api/jobs?${params}`, { signal: controller.signal });
        const json = await response.json();
        if (!json.success) throw new Error(json.message || "Unable to refresh calls.");
        setJobs(json.data);
      } catch (err) { if (!controller.signal.aborted) setError((err as Error).message); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, genre, minBudget, maxBudget, technicalFit]);
  const visible = jobs.filter((job) => !excludedIds.includes(job.id));
  return <>
    <div className="mb-6 space-y-4 rounded-2xl border border-line bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-end gap-2 sm:grid sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
        <div className="min-w-0 flex-1"><label htmlFor="call-search" className="mb-2 block text-xs font-medium text-muted">Title or place</label><Input id="call-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search open calls" /></div>
        <button
          type="button"
          onClick={() => setShowFilters((v) => !v)}
          aria-expanded={showFilters}
          aria-controls="call-filters"
          className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-lg border border-field bg-surface px-3 text-sm font-medium text-ink sm:hidden"
        >
          <SlidersHorizontal className="h-4 w-4" aria-hidden /> Filters{activeFilters > 0 && <span className="rounded-full bg-brand-fill px-1.5 text-xs tabular-nums text-on-brand">{activeFilters}</span>}
        </button>
        <div className={`${showFilters ? "grid" : "hidden"} mt-2 basis-full grid-cols-2 gap-4 sm:mt-0 sm:grid lg:col-span-2`}>
          <div><label htmlFor="call-min-budget" className="mb-2 block text-xs font-medium text-muted">Fee from (€)</label><Input id="call-min-budget" type="number" inputMode="numeric" min={0} value={minBudget} onChange={(event) => setMinBudget(event.target.value)} /></div>
          <div><label htmlFor="call-max-budget" className="mb-2 block text-xs font-medium text-muted">Fee up to (€)</label><Input id="call-max-budget" type="number" inputMode="numeric" min={0} value={maxBudget} onChange={(event) => setMaxBudget(event.target.value)} /></div>
        </div>
      </div>
      <div id="call-filters" className={`${showFilters ? "" : "hidden"} space-y-4 sm:block`}>
      <div>
        <p className="mb-2 text-xs font-medium text-muted">Genre</p>
        <HierarchicalPicker
          groups={GENRE_PICKER_GROUPS}
          selectedGroupIds={genreGroup ? [genreGroup] : []}
          selectedChildIds={genre ? [genre] : []}
          onGroupToggle={(groupId) => { setGenreGroup((prev) => (prev === groupId ? null : groupId)); setGenre(""); }}
          onChildToggle={(slug) => setGenre((prev) => (prev === slug ? "" : slug))}
          maxChildrenPerGroup={1}
          mode="single-select-group"
          groupLabel="Genre"
          childLabel="Subgenre"
        />
      </div>
      {canMatch && <label className="flex items-center gap-2 text-sm text-muted"><input type="checkbox" className="h-5 w-5 shrink-0" checked={technicalFit} onChange={(event) => setTechnicalFit(event.target.checked)} />Only show events covering my technical rider</label>}
      </div>
      <p role="status" className="text-xs text-muted">{loading ? "Refreshing open calls…" : `${visible.length} open call${visible.length === 1 ? "" : "s"}`}</p>
    </div>
    {error && <p role="alert" className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{error} Previous results may be out of date.</p>}
    <JobListings jobs={visible} hideSearch ctaLabel={ctaLabel} ctaHref={ctaHref} onApply={onApply} />
  </>;
}
