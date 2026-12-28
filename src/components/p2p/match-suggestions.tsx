"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Handshake, MapPin } from "lucide-react";
import { ProfileArtwork } from "@/components/artists/profile-artwork";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/dashboard/empty-state";

interface Suggestion {
  musicianId: string;
  stageName: string;
  profileImage: string | null;
  location: string;
  roles: string[];
  genres: string[];
}

export function MatchSuggestions() {
  const router = useRouter();
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  // The last person passed on, so a mis-tap can be undone. Passing is only local, so undo just puts them back.
  const [lastPassed, setLastPassed] = useState<{ suggestion: Suggestion; index: number } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/p2p/matches/suggestions")
      .then((res) => res.json())
      .then((json) => {
        if (cancelled) return;
        if (json.success) { setSuggestions(json.data); setLoadFailed(false); } else setLoadFailed(true);
      })
      .catch(() => { if (!cancelled) setLoadFailed(true); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [attempt]);

  const retry = () => { setLoading(true); setLoadFailed(false); setAttempt((n) => n + 1); };

  const respond = async (musicianId: string, liked: boolean) => {
    setBusyId(musicianId);
    setMessage(null);
    setError(null);
    try {
      if (liked) {
        const json = await fetch("/api/p2p/matches", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ targetMusicianId: musicianId }),
        }).then((res) => res.json()).catch(() => null);
        if (!json?.success) {
          // Keep the card so they can try again; nothing was sent.
          setError(json?.message ?? "That didn't go through. Check your connection and try again.");
          return;
        }
        setLastPassed(null);
        if (json.data.status === "mutual") {
          setMessage(`You're both interested. Your conversation is open in Messages.`);
          router.refresh();
        }
      } else {
        const index = suggestions.findIndex((s) => s.musicianId === musicianId);
        if (index >= 0) setLastPassed({ suggestion: suggestions[index], index });
      }
      setSuggestions((prev) => prev.filter((s) => s.musicianId !== musicianId));
    } finally {
      setBusyId(null);
    }
  };

  const undoPass = () => {
    if (!lastPassed) return;
    setSuggestions((prev) => [...prev.slice(0, lastPassed.index), lastPassed.suggestion, ...prev.slice(lastPassed.index)]);
    setLastPassed(null);
  };

  const notices = (
    <>
      {message && <p role="status" className="text-sm font-medium text-brand">{message}</p>}
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {lastPassed && (
        <p role="status" className="flex flex-wrap items-center gap-2 text-sm text-muted">
          {lastPassed.suggestion.stageName} hidden for now.
          <button type="button" onClick={undoPass} className="font-semibold text-brand hover:underline">Undo</button>
        </p>
      )}
    </>
  );

  if (loading) return <p className="text-sm text-muted">Finding suggestions…</p>;

  if (loadFailed) {
    return (
      <div className="empty-state">
        <p role="alert" className="text-sm text-muted">Suggestions couldn&apos;t be loaded.</p>
        <Button variant="outline" size="sm" className="mt-3" onClick={retry}>Try again</Button>
      </div>
    );
  }

  if (suggestions.length === 0) {
    return (
      <div className="space-y-3">
        {notices}
        <EmptyState title="No new suggestions right now" action={{ href: "/creative/p2p/questionnaire", label: "Update what you're looking for" }}>
          Suggestions come from your answers about who you want to work with. Check back soon, or widen what you&apos;re looking for.
        </EmptyState>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {notices}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 wide:grid-cols-4">
        {suggestions.map((s) => (
          <Card key={s.musicianId}>
            <CardContent className="p-5">
              <div className="flex items-center gap-3">
                <ProfileArtwork src={s.profileImage ?? undefined} alt="" sizes="48px" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand-soft text-lg font-semibold text-brand">
                  <span aria-hidden>{s.stageName.trim().charAt(0).toUpperCase()}</span>
                </ProfileArtwork>
                <div className="min-w-0">
                  <h3 className="truncate font-semibold text-ink"><Link href={`/artists/${s.musicianId}`} className="hover:text-brand hover:underline">{s.stageName}</Link></h3>
                  {s.roles.length > 0 && <p className="truncate text-sm text-muted">{s.roles.slice(0, 3).join(" · ")}</p>}
                </div>
              </div>
              {s.location && (
                <p className="mt-1 flex items-center gap-1 text-sm text-muted">
                  <MapPin className="h-3.5 w-3.5" />
                  {s.location}
                </p>
              )}
              {s.genres.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {s.genres.slice(0, 4).map((g) => (
                    <Badge key={g} variant="secondary">
                      {g}
                    </Badge>
                  ))}
                </div>
              )}
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <Button variant="ghost" size="sm" className="hidden sm:inline-flex" asChild><Link href={`/artists/${s.musicianId}`}>View profile</Link></Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => respond(s.musicianId, false)}
                  disabled={busyId === s.musicianId}
                >
                  Not now
                </Button>
                <Button size="sm" onClick={() => respond(s.musicianId, true)} disabled={busyId === s.musicianId}>
                  <Handshake className="mr-1.5 h-4 w-4" aria-hidden /> Interested
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
