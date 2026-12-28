"use client";

import { useState } from "react";
import { useFormSaveBar } from "@/components/common/save-bar";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { HierarchicalPicker } from "@/components/common/hierarchical-picker";
import { GENRE_GROUPS, SERVICES } from "@/config";
import { usePublishCardPreview } from "@/components/dashboard/profile-card-preview";

const GENRE_PICKER_GROUPS = GENRE_GROUPS.map((g) => ({
  id: g.slug, name: g.name, children: g.subgenres.map((s) => ({ id: s.slug, name: s.name })),
}));
const OTHER_SLUGS = new Set(GENRE_GROUPS.flatMap((g) => g.subgenres.filter((s) => s.isOther).map((s) => s.slug)));

interface MusicianProfileFormProps {
  initial: {
    stageName: string;
    bio: string;
    location: string;
    experienceYears: number;
    mainGenreGroupSlug: string | null;
    genreSubtypeSlugs: string[];
    genreCustomLabel: string | null;
    serviceSlugs: string[];
    instruments: string[];
  };
}

export function MusicianProfileForm({ initial }: MusicianProfileFormProps) {
  const [stageName, setStageName] = useState(initial.stageName);
  const [location, setLocation] = useState(initial.location);
  const [bio, setBio] = useState(initial.bio);
  const [experienceYears, setExperienceYears] = useState(initial.experienceYears);
  const [mainGenreGroup, setMainGenreGroup] = useState<string | null>(initial.mainGenreGroupSlug);
  const [genreSubtypes, setGenreSubtypes] = useState<string[]>(initial.genreSubtypeSlugs);
  const [customLabel, setCustomLabel] = useState(initial.genreCustomLabel ?? "");
  const [serviceSlugs, setServiceSlugs] = useState<string[]>(initial.serviceSlugs);

  const values = { stageName, location, bio, experienceYears, mainGenreGroup, genreSubtypes, customLabel, serviceSlugs };
  usePublishCardPreview("musician-profile", {
    stageName, location, bio,
    experienceYears: Number(experienceYears) || 0,
    genrePicks: genreSubtypes.flatMap((slug) => {
      const sub = GENRE_GROUPS.flatMap((g) => g.subgenres).find((g) => g.slug === slug);
      return sub ? [{ subtypeId: slug, subtypeSlug: slug, subtypeName: sub.name, customLabel: OTHER_SLUGS.has(slug) ? customLabel.trim() || null : null }] : [];
    }),
  });

  const selectedOtherSlug = genreSubtypes.find((slug) => OTHER_SLUGS.has(slug));

  const toggleGenreGroup = (groupId: string) => {
    // single-select-group: picking a new main genre clears prior subgenre picks
    setMainGenreGroup((prev) => (prev === groupId ? null : groupId));
    setGenreSubtypes([]);
    setCustomLabel("");
  };

  const toggleGenreSubtype = (slug: string) => {
    setGenreSubtypes((prev) => (prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug]));
  };

  const toggleService = (slug: string) => {
    setServiceSlugs((prev) => (prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug]));
  };

  const persist = async (v: typeof values): Promise<string | null> => {
    const res = await fetch("/api/musicians/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        stageName: v.stageName,
        location: v.location,
        bio: v.bio,
        experienceYears: Number(v.experienceYears) || 0,
        services: v.serviceSlugs,
        ...(v.mainGenreGroup
          ? {
              mainGenreGroupSlug: v.mainGenreGroup,
              genrePicks: v.genreSubtypes.map((subtypeSlug) => ({
                subtypeSlug,
                ...(OTHER_SLUGS.has(subtypeSlug) ? { customLabel: v.customLabel.trim() } : {}),
              })),
            }
          : {}),
      }),
    });
    const json = await res.json();
    return json.success ? null : json.message ?? "Unable to save profile.";
  };

  useFormSaveBar("musician-profile", values, persist, (snapshot) => {
    setStageName(snapshot.stageName); setLocation(snapshot.location); setBio(snapshot.bio);
    setExperienceYears(snapshot.experienceYears); setMainGenreGroup(snapshot.mainGenreGroup);
    setGenreSubtypes(snapshot.genreSubtypes); setCustomLabel(snapshot.customLabel); setServiceSlugs(snapshot.serviceSlugs);
  });

  return (
    <Card id="profile-details" className="mt-6 scroll-mt-6">
      <CardHeader>
        <CardTitle>Profile Details</CardTitle>
        <CardDescription>Keep your bio, location, and skills current.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-sm font-medium">Stage or professional name</label>
            <Input aria-label="Stage or professional name" value={stageName} onChange={(e) => setStageName(e.target.value)} />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium">Location</label>
            <Input aria-label="Location" value={location} onChange={(e) => setLocation(e.target.value)} />
          </div>
        </div>
        <div>
          <label className="mb-1.5 block text-sm font-medium">Years of experience</label>
          <Input aria-label="Years of experience"
            type="number"
            min={0}
            max={100}
            value={experienceYears}
            onChange={(e) => setExperienceYears(Number(e.target.value))}
            className="max-w-[160px]"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-sm font-medium">Bio</label>
          <textarea aria-label="Bio"
            className="min-h-32 w-full rounded-lg border border-field bg-sand-50 px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wine-500"
            value={bio}
            onChange={(e) => setBio(e.target.value)}
          />
        </div>
        <div>
          <label className="mb-2 block text-sm font-medium">Genre</label>
          <p className="mb-2 text-xs text-muted">Pick one main genre, then 1-3 subgenres within it.</p>
          <HierarchicalPicker
            groups={GENRE_PICKER_GROUPS}
            selectedGroupIds={mainGenreGroup ? [mainGenreGroup] : []}
            selectedChildIds={genreSubtypes}
            onGroupToggle={toggleGenreGroup}
            onChildToggle={toggleGenreSubtype}
            maxChildrenPerGroup={3}
            mode="single-select-group"
            groupLabel="Main genre"
            childLabel="Subgenre"
          />
          {selectedOtherSlug && (
            <Input aria-label="Describe your custom genre tag"
              className="mt-2 max-w-sm"
              placeholder="Describe your custom genre tag"
              value={customLabel}
              onChange={(e) => setCustomLabel(e.target.value)}
            />
          )}
        </div>
        <div>
          <label className="mb-2 block text-sm font-medium">Services you offer</label>
          <p className="mb-2 text-xs text-muted">What clients can book you for. This is separate from your genre or creative category.</p>
          <div className="flex flex-wrap gap-2">
            {SERVICES.map((service) => (
              <button key={service.slug} type="button" onClick={() => toggleService(service.slug)}>
                <Badge variant={serviceSlugs.includes(service.slug) ? "default" : "outline"}>{service.name}</Badge>
              </button>
            ))}
          </div>
        </div>
        {initial.instruments.length > 0 && (
          <div>
            <label className="mb-2 block text-sm font-medium">Instruments</label>
            <p className="mb-2 text-xs text-muted">Set from the roles you picked above.</p>
            <div className="flex flex-wrap gap-2">
              {initial.instruments.map((instrument) => (
                <Badge key={instrument} variant="secondary">{instrument}</Badge>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
