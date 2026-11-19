"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import { useFormSaveBar } from "@/components/common/save-bar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { MAX_FEATURED_MEDIA, MEDIA_PROVIDER_LABELS, parseMediaUrl, type FeaturedMediaItem } from "@/lib/media-embed";

export function FeaturedMediaForm({ initial }: { initial: FeaturedMediaItem[] }) {
  const [items, setItems] = useState<FeaturedMediaItem[]>(initial);
  const update = (index: number, patch: Partial<FeaturedMediaItem>) => setItems((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)));

  useFormSaveBar("featured-media", items, async (value) => {
    const cleaned = value.filter((item) => item.url.trim()).map((item) => ({ url: item.url.trim(), title: item.title?.trim() || undefined }));
    const bad = cleaned.find((item) => !parseMediaUrl(item.url));
    if (bad) return `"${bad.url}" isn't a supported link. Use YouTube, Vimeo, SoundCloud, Mixcloud, Apple Music or Audiomack.`;
    const res = await fetch("/api/musicians/me", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ featuredMedia: cleaned }) });
    const json = await res.json();
    return json.success ? null : (json.errors?.fieldErrors?.featuredMedia?.join(" ") ?? json.message ?? "Unable to save media.");
  }, setItems);

  return (
    <Card id="media" className="mt-6 scroll-mt-6">
      <CardHeader>
        <CardTitle>Videos & listening links</CardTitle>
        <CardDescription>
          Paste a link and it plays right on your profile. Works with YouTube (public or unlisted), Vimeo, SoundCloud, Mixcloud, Apple Music and Audiomack. You host the media on your own account; we only keep the link.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {items.map((item, index) => {
          const media = parseMediaUrl(item.url);
          return (
            <div key={index} className="rounded-xl border border-line p-3">
              <div className="flex flex-wrap gap-2">
                <Input aria-label={`Media link ${index + 1}`} type="url" placeholder="https://youtu.be/…" value={item.url} onChange={(e) => update(index, { url: e.target.value })} className="min-w-[220px] flex-1" />
                <Input aria-label={`Media title ${index + 1}`} placeholder="Title (optional)" maxLength={100} value={item.title ?? ""} onChange={(e) => update(index, { title: e.target.value })} className="w-48" />
                <Button type="button" variant="outline" size="icon" aria-label="Remove link" onClick={() => setItems((prev) => prev.filter((_, i) => i !== index))}><X className="h-4 w-4" /></Button>
              </div>
              {item.url.trim() && <p className={`mt-1.5 text-xs ${media ? "text-emerald-600" : "text-red-600"}`}>{media ? `${MEDIA_PROVIDER_LABELS[media.provider]} link recognised` : "Not a supported link yet"}</p>}
            </div>
          );
        })}
        {items.length < MAX_FEATURED_MEDIA && (
          <Button type="button" variant="outline" onClick={() => setItems((prev) => [...prev, { url: "", title: "" }])}><Plus className="mr-2 h-4 w-4" />Add a link</Button>
        )}
        <p className="text-xs text-muted">Tip: Private YouTube videos can&apos;t be played by visitors. Set the video to Unlisted instead.</p>
      </CardContent>
    </Card>
  );
}
