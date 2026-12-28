"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { ArtistCard } from "@/components/artists/artist-card";
import type { MusicianProfile } from "@/types";

/** The card fields the profile forms can change before saving. */
export type CardPreviewPatch = Partial<Pick<MusicianProfile,
  "stageName" | "location" | "bio" | "experienceYears" | "performanceFee" | "profileImage" | "bannerImage" | "categoryPicks" | "genrePicks">>;

const PublishContext = createContext<((source: string, patch: CardPreviewPatch) => void) | null>(null);
const PreviewContext = createContext<MusicianProfile | null>(null);

/**
 * Holds the saved profile plus each form's unsaved edits, so the card
 * preview shows what clients will see before the creative saves.
 */
export function ProfilePreviewProvider({ saved, children }: { saved: MusicianProfile; children: ReactNode }) {
  const [patches, setPatches] = useState<Record<string, CardPreviewPatch>>({});
  const publish = useCallback((source: string, patch: CardPreviewPatch) => setPatches((prev) => ({ ...prev, [source]: patch })), []);
  const preview = useMemo(() => Object.values(patches).reduce<MusicianProfile>((artist, patch) => ({ ...artist, ...patch }), saved), [saved, patches]);
  return (
    <PublishContext.Provider value={publish}>
      <PreviewContext.Provider value={preview}>{children}</PreviewContext.Provider>
    </PublishContext.Provider>
  );
}

/** A form calls this with its current values; outside a preview provider it does nothing. */
export function usePublishCardPreview(source: string, patch: CardPreviewPatch) {
  const publish = useContext(PublishContext);
  const key = JSON.stringify(patch);
  useEffect(() => {
    publish?.(source, JSON.parse(key) as CardPreviewPatch);
  }, [publish, source, key]);
}

/** The search card as clients will see it. It's a picture of the card, so it can't be clicked or tabbed into. */
export function ProfileCardPreview() {
  const artist = useContext(PreviewContext);
  if (!artist) return null;
  return (
    <div inert className="select-none">
      <ArtistCard artist={artist} />
    </div>
  );
}
