"use client";

import { useState } from "react";
import Link from "next/link";
import { Search, SlidersHorizontal, MapPin, Clock } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StarRating } from "@/components/common/star-rating";
import { HierarchicalPicker } from "@/components/common/hierarchical-picker";
import { CATEGORY_GROUPS } from "@/config";
import { getInitials } from "@/lib/utils";
import type { MusicianProfile } from "@/types";

const CATEGORY_PICKER_GROUPS = CATEGORY_GROUPS.map((g) => ({
  id: g.slug, name: g.name, children: g.subcategories.map((s) => ({ id: s.slug, name: s.name })),
}));

export function VenueTalentSearch({ talent }: { talent: MusicianProfile[] }) {
  const [query, setQuery] = useState("");
  const [selectedGroups, setSelectedGroups] = useState<string[]>([]);
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [showFilters, setShowFilters] = useState(false);

  const toggleGroup = (groupId: string) => {
    setSelectedGroups((prev) => {
      if (prev.includes(groupId)) {
        const group = CATEGORY_PICKER_GROUPS.find((g) => g.id === groupId);
        if (group) setSelectedCategories((cur) => cur.filter((id) => !group.children.some((c) => c.id === id)));
        return prev.filter((g) => g !== groupId);
      }
      return [...prev, groupId];
    });
  };
  const toggleCategory = (slug: string) => {
    setSelectedCategories((prev) => (prev.includes(slug) ? prev.filter((c) => c !== slug) : [...prev, slug]));
  };

  const filtered = talent.filter((t) => {
    const matchesQuery =
      !query || t.stageName.toLowerCase().includes(query.toLowerCase()) || t.location.toLowerCase().includes(query.toLowerCase());
    const matchesCat = selectedCategories.length === 0 || t.categoryPicks.some((p) => selectedCategories.includes(p.subtypeSlug));
    return matchesQuery && matchesCat;
  });

  return (
    <>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center mb-6">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted" />
          <Input aria-label="Search by name or location" placeholder="Search by name or location..." value={query} onChange={(e) => setQuery(e.target.value)} className="pl-10" />
        </div>
        <Button variant="outline" onClick={() => setShowFilters(!showFilters)}>
          <SlidersHorizontal className="mr-2 h-4 w-4" />
          Filters
          {selectedCategories.length > 0 && <Badge className="ml-2" variant="default">{selectedCategories.length}</Badge>}
        </Button>
      </div>

      {showFilters && (
        <div className="mb-6 rounded-xl border border-line bg-sand-100 p-4">
          <div className="flex items-center justify-between mb-3">
            <span className="text-sm font-medium text-ink">Creative Categories</span>
            {selectedCategories.length > 0 && (
              <button className="text-xs text-wine-600 hover:underline" onClick={() => { setSelectedGroups([]); setSelectedCategories([]); }}>
                Clear all
              </button>
            )}
          </div>
          <HierarchicalPicker
            groups={CATEGORY_PICKER_GROUPS}
            selectedGroupIds={selectedGroups}
            selectedChildIds={selectedCategories}
            onGroupToggle={toggleGroup}
            onChildToggle={toggleCategory}
            mode="filter"
            groupLabel="Category"
            childLabel="Role"
          />
        </div>
      )}

      <p className="mb-4 text-sm text-muted">Showing {filtered.length} creative{filtered.length !== 1 ? "s" : ""}</p>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.map((t) => (
          <Link key={t.id} href={`/artists/${t.id}`}>
            <Card className="group hover:shadow-lg hover:-translate-y-1 transition-[transform,box-shadow] h-full">
              <CardContent className="p-5">
                <div className="flex items-center gap-3 mb-3">
                  <div className="h-12 w-12 rounded-full bg-wine-100 flex items-center justify-center text-wine-700 font-bold text-sm">
                    {getInitials(t.stageName)}
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-semibold text-ink group-hover:text-wine-600 truncate">{t.stageName}</h3>
                    <p className="text-xs text-muted">
                      {t.categoryPicks[0]?.groupName ?? "Creative"}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 text-xs text-muted mb-2">
                  {t.location && <span className="flex items-center gap-1"><MapPin className="h-3 w-3" />{t.location}</span>}
                  <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{t.experienceYears}yr</span>
                </div>
                <StarRating rating={t.rating} size="sm" showValue reviewCount={t.reviewCount} />
                <div className="mt-2 flex flex-wrap gap-1">
                  {t.genrePicks.map((p) => <Badge key={p.subtypeId} variant="secondary" className="text-xs">{p.customLabel ?? p.subtypeName}</Badge>)}
                </div>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
      {filtered.length === 0 && (
        <div className="text-center py-16 text-muted">
          <Search className="mx-auto h-10 w-10 mb-3" />
          <p>No talent found. Try adjusting your search or filters.</p>
        </div>
      )}
    </>
  );
}
