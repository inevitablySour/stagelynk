"use client";

import { useState } from "react";
import { useFormSaveBar } from "@/components/common/save-bar";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { VENUE_TYPES } from "@/config";
import { ImageUploadButton } from "@/components/common/image-upload-button";
import { ProfileArtwork } from "@/components/artists/profile-artwork";

interface VenueProfileFormProps {
  initial: {
    venueName: string;
    description: string;
    location: string;
    capacity: number;
    venueType: string;
    profileImage: string;
    bannerImage: string;
  };
}

export function VenueProfileForm({ initial }: VenueProfileFormProps) {
  const [venueName, setVenueName] = useState(initial.venueName);
  const [location, setLocation] = useState(initial.location);
  const [description, setDescription] = useState(initial.description);
  const [capacity, setCapacity] = useState(initial.capacity);
  const [venueType, setVenueType] = useState(initial.venueType);
  const [profileImage, setProfileImage] = useState(initial.profileImage);
  const [bannerImage, setBannerImage] = useState(initial.bannerImage);

  const values = { venueName, location, description, capacity, venueType, profileImage, bannerImage };
  useFormSaveBar("venue-profile", values, async (v) => {
    const res = await fetch("/api/venues/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ venueName: v.venueName, location: v.location, description: v.description, capacity: Number(v.capacity) || 0, venueType: v.venueType, profileImage: v.profileImage, bannerImage: v.bannerImage }),
    });
    const json = await res.json();
    return json.success ? null : json.message ?? "Unable to save profile.";
  }, (snapshot) => {
    setVenueName(snapshot.venueName); setLocation(snapshot.location); setDescription(snapshot.description);
    setCapacity(snapshot.capacity); setVenueType(snapshot.venueType); setProfileImage(snapshot.profileImage); setBannerImage(snapshot.bannerImage);
  });

  return (
    <Card id="venue-details" className="mt-6 scroll-mt-6">
      <CardHeader>
        <CardTitle>Business details</CardTitle>
        <CardDescription>Keep your details current for the creatives you contact.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <p className="mb-2 text-sm font-medium">Profile picture or logo</p>
            <div className="flex items-center gap-3">
              <ProfileArtwork src={profileImage} alt="Profile picture preview" sizes="80px" className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-xs text-brand">None</ProfileArtwork>
              <ImageUploadButton kind="profile" label="Upload picture" current={profileImage} onUploaded={setProfileImage} />
              {profileImage && <button type="button" className="text-xs text-muted underline" onClick={() => setProfileImage("")}>Remove</button>}
            </div>
          </div>
          <div>
            <p className="mb-2 text-sm font-medium">Cover image</p>
            <ProfileArtwork src={bannerImage} alt="Cover preview" sizes="240px" className="mb-2 flex h-20 items-center justify-center rounded-xl bg-brand-soft text-xs text-brand">No cover yet</ProfileArtwork>
            <div className="flex items-center gap-3">
              <ImageUploadButton kind="banner" label="Upload cover" current={bannerImage} onUploaded={setBannerImage} />
              {bannerImage && <button type="button" className="text-xs text-muted underline" onClick={() => setBannerImage("")}>Remove</button>}
            </div>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-sm font-medium">Venue or business name</label>
            <Input aria-label="Venue or business name" value={venueName} onChange={(e) => setVenueName(e.target.value)} />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium">Location</label>
            <Input aria-label="Location" value={location} onChange={(e) => setLocation(e.target.value)} />
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-sm font-medium">Capacity (if you host events)</label>
            <Input aria-label="Capacity (if you host events)" type="number" min={0} value={capacity} onChange={(e) => setCapacity(Number(e.target.value))} />
          </div>
        </div>
        <div>
          <label className="mb-2 block text-sm font-medium">Venue type</label>
          <div className="flex flex-wrap gap-2">
            {VENUE_TYPES.map((type) => (
              <button key={type} type="button" onClick={() => setVenueType(type)}>
                <Badge variant={venueType === type ? "default" : "outline"}>{type}</Badge>
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="mb-1.5 block text-sm font-medium">Description</label>
          <textarea aria-label="Description"
            className="min-h-32 w-full rounded-lg border border-field bg-sand-50 px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wine-500"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
      </CardContent>
    </Card>
  );
}
