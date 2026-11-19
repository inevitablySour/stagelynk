"use client";

import { useState } from "react";
import { useFormSaveBar } from "@/components/common/save-bar";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { VENUE_TYPES } from "@/config";

interface VenueProfileFormProps {
  initial: {
    venueName: string;
    description: string;
    location: string;
    capacity: number;
    venueType: string;
  };
}

export function VenueProfileForm({ initial }: VenueProfileFormProps) {
  const [venueName, setVenueName] = useState(initial.venueName);
  const [location, setLocation] = useState(initial.location);
  const [description, setDescription] = useState(initial.description);
  const [capacity, setCapacity] = useState(initial.capacity);
  const [venueType, setVenueType] = useState(initial.venueType);

  const values = { venueName, location, description, capacity, venueType };
  useFormSaveBar("venue-profile", values, async (v) => {
    const res = await fetch("/api/venues/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ venueName: v.venueName, location: v.location, description: v.description, capacity: Number(v.capacity) || 0, venueType: v.venueType }),
    });
    const json = await res.json();
    return json.success ? null : json.message ?? "Unable to save profile.";
  }, (snapshot) => {
    setVenueName(snapshot.venueName); setLocation(snapshot.location); setDescription(snapshot.description);
    setCapacity(snapshot.capacity); setVenueType(snapshot.venueType);
  });

  return (
    <Card id="venue-details" className="mt-6 scroll-mt-6">
      <CardHeader>
        <CardTitle>Venue Details</CardTitle>
        <CardDescription>Keep your details current for the creatives you contact.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-sm font-medium">Venue or business name</label>
            <Input value={venueName} onChange={(e) => setVenueName(e.target.value)} />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium">Location</label>
            <Input value={location} onChange={(e) => setLocation(e.target.value)} />
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-sm font-medium">Capacity (if you host events)</label>
            <Input type="number" min={0} value={capacity} onChange={(e) => setCapacity(Number(e.target.value))} />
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
          <textarea
            className="min-h-32 w-full rounded-lg border border-stone-300 bg-sand-50 px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive-500"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
      </CardContent>
    </Card>
  );
}
