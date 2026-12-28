"use client";

import { useState } from "react";
import { useFormSaveBar } from "@/components/common/save-bar";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ImageUploadButton } from "@/components/common/image-upload-button";
import { ProfileArtwork } from "@/components/artists/profile-artwork";
import { HierarchicalPicker } from "@/components/common/hierarchical-picker";
import { CATEGORY_GROUPS } from "@/config";
import { usePublishCardPreview } from "@/components/dashboard/profile-card-preview";

const CATEGORY_PICKER_GROUPS = CATEGORY_GROUPS.map((g) => ({
  id: g.slug, name: g.name, children: g.subcategories.map((s) => ({ id: s.slug, name: s.name })),
}));
const INSTRUMENTALIST_SLUG = "instrumentalist-session-musician";
const INSTRUMENT_TYPES = CATEGORY_GROUPS
  .flatMap((g) => g.subcategories)
  .find((s) => s.slug === INSTRUMENTALIST_SLUG)?.instrumentTypes ?? [];

export interface CategoryPick {
  subtypeSlug: string;
  instrumentTypeSlug?: string;
}

export interface DiscoveryDetails {
  categoryPicks: CategoryPick[];
  influences: string[];
  favorites: string[];
  performanceFee: number | null;
  hourlyFee: number | null;
  dayFee: number | null;
  profileImage: string | null;
  bannerImage: string | null;
}

export function ArtistDiscoveryDetailsForm({ initial }: { initial: DiscoveryDetails }) {
  const [profileImage, setProfileImage] = useState(initial.profileImage ?? "");
  const [bannerImage, setBannerImage] = useState(initial.bannerImage ?? "");
  const [influences, setInfluences] = useState(initial.influences.join(", "));
  const [favorites, setFavorites] = useState([0, 1, 2, 3].map((i) => initial.favorites[i] ?? ""));
  const [fees, setFees] = useState({ performanceFee: String(initial.performanceFee ?? ""), hourlyFee: String(initial.hourlyFee ?? ""), dayFee: String(initial.dayFee ?? "") });

  const groupIds = Array.from(new Set(
    initial.categoryPicks.map((p) => CATEGORY_GROUPS.find((g) => g.subcategories.some((s) => s.slug === p.subtypeSlug))?.slug).filter((v): v is string => Boolean(v))
  ));
  const [selectedGroups, setSelectedGroups] = useState<string[]>(groupIds);
  const [selectedSubtypes, setSelectedSubtypes] = useState<string[]>(initial.categoryPicks.map((p) => p.subtypeSlug));
  const [instrumentTypes, setInstrumentTypes] = useState<string[]>(
    initial.categoryPicks.filter((p) => p.instrumentTypeSlug).map((p) => p.instrumentTypeSlug!)
  );

  const toggleGroup = (groupId: string) => {
    setSelectedGroups((prev) => {
      if (prev.includes(groupId)) {
        const group = CATEGORY_PICKER_GROUPS.find((g) => g.id === groupId);
        if (group) {
          const childIds = new Set(group.children.map((c) => c.id));
          setSelectedSubtypes((cur) => cur.filter((id) => !childIds.has(id)));
          if (groupId === CATEGORY_GROUPS.find((g) => g.slug === "music-audio-production")?.slug) setInstrumentTypes([]);
        }
        return prev.filter((g) => g !== groupId);
      }
      return [...prev, groupId];
    });
  };
  const toggleSubtype = (slug: string) => {
    setSelectedSubtypes((prev) => {
      if (prev.includes(slug)) {
        if (slug === INSTRUMENTALIST_SLUG) setInstrumentTypes([]);
        return prev.filter((s) => s !== slug);
      }
      return [...prev, slug];
    });
  };
  const toggleInstrumentType = (slug: string) => {
    setInstrumentTypes((prev) => (prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug]));
  };

  const isInstrumentalistSelected = selectedSubtypes.includes(INSTRUMENTALIST_SLUG);

  const values = { selectedGroups, selectedSubtypes, instrumentTypes, influences, favorites, fees, profileImage, bannerImage };
  usePublishCardPreview("artist-discovery", {
    profileImage: profileImage.trim() || undefined,
    bannerImage: bannerImage.trim() || undefined,
    performanceFee: fees.performanceFee === "" || Number.isNaN(Number(fees.performanceFee)) ? null : Number(fees.performanceFee),
    categoryPicks: selectedSubtypes.flatMap((slug) => {
      const group = CATEGORY_GROUPS.find((g) => g.subcategories.some((sub) => sub.slug === slug));
      const sub = group?.subcategories.find((c) => c.slug === slug);
      return group && sub ? [{ subtypeId: slug, subtypeSlug: slug, subtypeName: sub.name, groupName: group.name, groupSlug: group.slug }] : [];
    }),
  });
  useFormSaveBar("artist-discovery", values, async (v) => {
    const rate = (value: string) => (value === "" ? null : Number(value));
    const categoryPicks: CategoryPick[] = v.selectedSubtypes.map((subtypeSlug) =>
      subtypeSlug === INSTRUMENTALIST_SLUG
        ? v.instrumentTypes.map((instrumentTypeSlug) => ({ subtypeSlug, instrumentTypeSlug }))
        : [{ subtypeSlug }]
    ).flat();
    // An Instrumentalist pick with no instrument types chosen yet still counts as a role pick.
    const finalPicks = categoryPicks.length ? categoryPicks
      : v.selectedSubtypes.includes(INSTRUMENTALIST_SLUG) ? [{ subtypeSlug: INSTRUMENTALIST_SLUG }] : [];
    const response = await fetch("/api/musicians/me", {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        categoryPicks: finalPicks,
        influences: v.influences.split(",").map((t) => t.trim()).filter(Boolean),
        favorites: v.favorites.map((f) => f.trim()).filter(Boolean),
        performanceFee: rate(v.fees.performanceFee), hourlyFee: rate(v.fees.hourlyFee), dayFee: rate(v.fees.dayFee),
        profileImage: v.profileImage, bannerImage: v.bannerImage,
      }),
    });
    const json = await response.json();
    return json.success ? null : (json.message ?? "Check your selections, HTTP(S) image URLs and non-negative rates (up to two decimals).");
  }, (snapshot) => {
    setSelectedGroups(snapshot.selectedGroups); setSelectedSubtypes(snapshot.selectedSubtypes); setInstrumentTypes(snapshot.instrumentTypes);
    setInfluences(snapshot.influences); setFavorites(snapshot.favorites); setFees(snapshot.fees);
    setProfileImage(snapshot.profileImage); setBannerImage(snapshot.bannerImage);
  });
  return (
    <Card id="discovery" className="mt-6 scroll-mt-6">
      <CardHeader><CardTitle>What you do</CardTitle><CardDescription>Your roles, style, rates and photos. Clients search by role first. Leave a rate blank if you&apos;d rather discuss the price.</CardDescription></CardHeader>
      <CardContent>
        <form onSubmit={(event) => event.preventDefault()} className="space-y-5">
          <div>
            <label className="mb-2 block text-sm font-medium">Category / role</label>
            <p className="mb-2 text-xs text-muted">Pick up to 3 roles per broad category.</p>
            <HierarchicalPicker
              groups={CATEGORY_PICKER_GROUPS}
              selectedGroupIds={selectedGroups}
              selectedChildIds={selectedSubtypes}
              onGroupToggle={toggleGroup}
              onChildToggle={toggleSubtype}
              maxChildrenPerGroup={3}
              mode="filter"
              groupLabel="Category"
              childLabel="Role"
            />
            {isInstrumentalistSelected && (
              <div className="mt-3 rounded-lg border border-line p-3">
                <p className="mb-2 text-xs font-medium text-muted">Instrument type</p>
                <div className="flex flex-wrap gap-1.5">
                  {INSTRUMENT_TYPES.map((instrument) => (
                    <Badge
                      key={instrument.slug}
                      variant={instrumentTypes.includes(instrument.slug) ? "default" : "outline"}
                      className="cursor-pointer px-2.5 py-1"
                      onClick={() => toggleInstrumentType(instrument.slug)}
                    >
                      {instrument.name}
                    </Badge>
                  ))}
                </div>
              </div>
            )}
          </div>
          <div><label htmlFor="influences" className="mb-2 block text-sm font-medium">Influences (comma-separated)</label><Input id="influences" value={influences} onChange={(event) => setInfluences(event.target.value)} placeholder="Artists, movements, styles" /></div>
          <fieldset><legend className="mb-3 text-sm font-medium">Four favorites</legend><p className="mb-3 text-xs text-muted">Artists, albums, films, or works that describe your taste. All optional.</p><div className="grid gap-3 sm:grid-cols-2">{[0, 1, 2, 3].map((index) => <Input key={index} aria-label={`Favorite ${index + 1}`} value={favorites[index]} onChange={(event) => setFavorites((prev) => prev.map((f, i) => (i === index ? event.target.value : f)))} maxLength={160} placeholder={`Favorite ${index + 1}`} />)}</div></fieldset>
          <fieldset><legend className="mb-1 text-sm font-medium">Your rates (EUR)</legend><p className="mb-3 text-xs text-muted">Fill in whichever fits how you work: a flat price per job or project (a show, a mix, a shoot, a design), or an hourly or day rate. Leave the rest blank.</p><div className="grid gap-3 sm:grid-cols-3">{([["performanceFee", "Per job or project"], ["hourlyFee", "Per hour"], ["dayFee", "Per day"]] as const).map(([key, label]) => <div key={key}><label htmlFor={key} className="mb-2 block text-xs text-muted">{label}</label><Input id={key} type="number" min={0} max={1000000} step="0.01" value={fees[key]} onChange={(event) => setFees((prev) => ({ ...prev, [key]: event.target.value }))} /></div>)}</div></fieldset>
          <div className="grid gap-5 sm:grid-cols-2">
            <div><label htmlFor="profile-image-url" className="mb-2 block text-sm font-medium">Profile photo</label><div className="mb-2 flex items-center gap-3">{profileImage && <ProfileArtwork src={profileImage} alt="Profile photo preview" sizes="48px" className="h-12 w-12 rounded-full" />}<ImageUploadButton kind="profile" label="Upload photo" current={profileImage} onUploaded={setProfileImage} /></div><Input id="profile-image-url" type="url" value={profileImage} onChange={(event) => setProfileImage(event.target.value)} /><ProfileArtwork src={profileImage} alt="Profile preview" sizes="80px" className="mt-3 flex h-20 w-20 items-center justify-center rounded-2xl bg-brand-soft text-xs text-brand">Preview</ProfileArtwork></div>
            <div><label htmlFor="banner-image-url" className="mb-2 block text-sm font-medium">Cover image</label><div className="mb-2"><ImageUploadButton kind="banner" label="Upload cover" current={bannerImage} onUploaded={setBannerImage} /></div><Input id="banner-image-url" type="url" value={bannerImage} onChange={(event) => setBannerImage(event.target.value)} /><ProfileArtwork src={bannerImage} alt="Cover preview" sizes="240px" className="mt-3 flex h-20 items-center justify-center rounded-xl bg-brand-soft text-xs text-brand">Cover preview</ProfileArtwork></div>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
