"use client";

import { X } from "lucide-react";
import { GENRE_GROUPS } from "@/config";

const nameOf = (slug: string) => GENRE_GROUPS.flatMap((g) => g.subgenres).find((s) => s.slug === slug)?.name ?? slug;

/** Pick up to `max` genres to tag a work, release or track with. */
export function GenreTagPicker({ value, onChange, max = 6, label = "Genres" }: { value: string[]; onChange: (next: string[]) => void; max?: number; label?: string }) {
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        {value.map((slug) => (
          <span key={slug} className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-0.5 text-xs">
            {nameOf(slug)}
            <button type="button" aria-label={`Remove ${nameOf(slug)}`} onClick={() => onChange(value.filter((s) => s !== slug))}><X className="h-3 w-3" /></button>
          </span>
        ))}
        {value.length < max && (
          <select aria-label={`Add ${label.toLowerCase()}`} value="" onChange={(e) => { if (e.target.value) onChange([...value, e.target.value]); }} className="h-7 rounded-lg border border-field bg-surface px-2 text-xs">
            <option value="">+ Add genre</option>
            {GENRE_GROUPS.map((group) => (
              <optgroup key={group.slug} label={group.name}>
                {group.subgenres.filter((s) => !value.includes(s.slug)).map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}
              </optgroup>
            ))}
          </select>
        )}
      </div>
    </div>
  );
}
