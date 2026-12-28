"use client";

import { useState } from "react";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { useRouter } from "next/navigation";
import { Apple, Music2, Plus, LinkIcon, Disc3, Trash2, X } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ImageUploadButton } from "@/components/common/image-upload-button";
import { discardUpload } from "@/lib/upload-client";
import { TrackPlayer } from "@/components/common/track-player";
import { AudioClipEditor } from "@/components/common/audio-clip-editor";
import { GenreTagPicker } from "@/components/common/genre-tag-picker";
import { ProfileArtwork } from "@/components/artists/profile-artwork";

interface TrackDraft {
  title: string;
  genre: string;
  previewUrl: string;
}

export interface AlbumRow {
  id: string;
  title: string;
  source: string;
  genreSlugs: string[];
  tracks: { id: string; title: string; genreSlugs: string[] }[];
}

export function DiscographyManager({ albums }: { albums: AlbumRow[] }) {
  const [ask, askDialog] = useConfirm();
  const router = useRouter();
  const [mode, setMode] = useState<"connect" | "manual">("connect");
  const [albumTitle, setAlbumTitle] = useState("");
  const [coverArt, setCoverArt] = useState("");
  const [releaseYear, setReleaseYear] = useState(String(new Date().getFullYear()));
  const [tracks, setTracks] = useState<TrackDraft[]>([{ title: "", genre: "", previewUrl: "" }]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rows, setRows] = useState(albums);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [tagging, setTagging] = useState<string | null>(null);
  const [tagMessage, setTagMessage] = useState<string | null>(null);
  const setAlbumTags = (id: string, genreSlugs: string[]) => setRows((prev) => prev.map((a) => (a.id === id ? { ...a, genreSlugs } : a)));
  const setTrackTags = (id: string, trackId: string, genreSlugs: string[]) => setRows((prev) => prev.map((a) => (a.id === id ? { ...a, tracks: a.tracks.map((t) => (t.id === trackId ? { ...t, genreSlugs } : t)) } : a)));
  async function saveTags(album: AlbumRow) {
    setTagMessage(null);
    const res = await fetch(`/api/discography/${album.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ genreSlugs: album.genreSlugs, tracks: album.tracks.map((t) => ({ id: t.id, genreSlugs: t.genreSlugs })) }) });
    const json = await res.json().catch(() => null);
    setTagMessage(json?.success ? "Tags saved." : json?.message ?? "Couldn't save tags.");
    if (json?.success) setTagging(null);
  }
  const [spotifyArtistId, setSpotifyArtistId] = useState("");
  const [importing, setImporting] = useState(false);
  const [importMessage, setImportMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const updateTrack = (index: number, field: keyof TrackDraft, value: string) => {
    setTracks((prev) => prev.map((t, i) => (i === index ? { ...t, [field]: value } : t)));
  };

  const addTrack = () => setTracks((prev) => [...prev, { title: "", genre: "", previewUrl: "" }]);
  const removeTrack = (index: number) => {
    discardUpload("/api/uploads/release-audio", tracks[index]?.previewUrl);
    setTracks((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSave = async () => {
    setError(null);
    const validTracks = tracks.filter((t) => t.title.trim().length > 0);
    if (albumTitle.trim().length < 1) {
      setError("Album title is required.");
      return;
    }
    if (validTracks.length === 0) {
      setError("Add at least one track with a title.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/discography", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          album: { title: albumTitle.trim(), releaseYear: Number(releaseYear) },
          tracks: validTracks.map((t, i) => ({
            title: t.title.trim(),
            genre: t.genre.trim() || undefined,
            trackNumber: i + 1,
            previewUrl: t.previewUrl || undefined,
          })),
          coverArtUrl: coverArt || undefined,
        }),
      });
      const json = await res.json();
      if (!json.success) {
        setError(json.message ?? "Unable to save album.");
        return;
      }
      setRows((prev) => [{ id: json.data.id, title: json.data.title, source: "manual", genreSlugs: [], tracks: json.data.tracks.map((t: { id: string; title: string }) => ({ id: t.id, title: t.title, genreSlugs: [] })) }, ...prev]);
      setAlbumTitle("");
      setReleaseYear(String(new Date().getFullYear()));
      setTracks([{ title: "", genre: "", previewUrl: "" }]);
      setCoverArt("");
      router.refresh();
    } catch {
      setError("Unable to save album.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSpotifyImport = async () => {
    if (spotifyArtistId.trim().length === 0) {
      setImportMessage({ ok: false, text: "Enter a Spotify artist ID first." });
      return;
    }
    setImporting(true);
    setImportMessage(null);
    try {
      const res = await fetch("/api/integrations/spotify/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ spotifyArtistId: spotifyArtistId.trim() }),
      });
      const json = await res.json();
      if (!json.success) {
        setImportMessage({ ok: false, text: json.message ?? "Unable to import from Spotify." });
        return;
      }
      setRows((prev) => [
        ...json.data.map((a: { id: string; title: string; source: string; tracks: { id: string; title: string }[] }) => ({
          id: a.id,
          title: a.title,
          source: a.source,
          genreSlugs: [],
          tracks: a.tracks.map((t) => ({ id: t.id, title: t.title, genreSlugs: [] })),
        })),
        ...prev,
      ]);
      setImportMessage({ ok: true, text: json.message });
      setSpotifyArtistId("");
      router.refresh();
    } catch {
      setImportMessage({ ok: false, text: "Unable to import from Spotify." });
    } finally {
      setImporting(false);
    }
  };

  const handleDelete = async (albumId: string) => {
    const album = rows.find((a) => a.id === albumId);
    if (!(await ask({ title: `Remove ${album ? `"${album.title}"` : "this work"} from your portfolio?`, body: "Its tracks and clips are removed from your profile too.", confirmLabel: "Remove", destructive: true, irreversible: true }))) return;
    setDeletingId(albumId);
    setError(null);
    try {
      const res = await fetch(`/api/discography/${albumId}`, { method: "DELETE" });
      const json = await res.json().catch(() => null);
      if (json?.success) {
        setRows((prev) => prev.filter((a) => a.id !== albumId));
        router.refresh();
      } else setError(json?.message ?? "That couldn't be removed. Try again.");
    } catch {
      setError("That couldn't be removed. Check your connection and try again.");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <>
      {askDialog}
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <button
          onClick={() => setMode("connect")}
          className={`rounded-xl border p-4 text-left transition-colors ${mode === "connect" ? "border-wine-500 bg-wine-50" : "border-line bg-sand-50"}`}
        >
          <LinkIcon className="h-6 w-6 text-wine-600" />
          <h3 className="mt-3 font-semibold">Connect platforms</h3>
          <p className="mt-1 text-sm text-muted">Import albums, tracks, artwork, and metadata automatically.</p>
        </button>
        <button
          onClick={() => setMode("manual")}
          className={`rounded-xl border p-4 text-left transition-colors ${mode === "manual" ? "border-wine-500 bg-wine-50" : "border-line bg-sand-50"}`}
        >
          <Disc3 className="h-6 w-6 text-wine-600" />
          <h3 className="mt-3 font-semibold">Manual entry</h3>
          <p className="mt-1 text-sm text-muted">Add your own album and track listing.</p>
        </button>
      </div>

      {mode === "connect" ? (
        <Card className="mt-6">
          <CardHeader>
            <CardTitle>Platform imports</CardTitle>
            <CardDescription>Import your public catalog using your artist ID on each platform.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-lg border border-line p-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-green-100 text-green-700 shrink-0"><Music2 className="h-5 w-5" /></div>
                <div className="flex-1 min-w-0">
                  <h4 className="font-medium">Spotify</h4>
                  <p className="text-sm text-muted">Paste your Spotify artist ID to pull albums, tracks, artwork, and preview URLs.</p>
                </div>
              </div>
              <div className="mt-3 flex gap-2">
                <Input aria-label="Spotify artist ID (from open.spotify.com/artist/...)"
                  placeholder="Spotify artist ID (from open.spotify.com/artist/...)"
                  value={spotifyArtistId}
                  onChange={(e) => setSpotifyArtistId(e.target.value)}
                  className="flex-1"
                />
                <Button onClick={handleSpotifyImport} disabled={importing}>
                  {importing ? "Importing..." : "Import"}
                </Button>
              </div>
              {importMessage && (
                <p className={`mt-2 text-sm ${importMessage.ok ? "text-emerald-700" : "text-red-600"}`}>{importMessage.text}</p>
              )}
            </div>
            <div className="rounded-lg border border-line p-4">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-surface-strong text-ink"><Apple className="h-5 w-5" /></div>
                <div className="min-w-0 flex-1 basis-40">
                  <h4 className="font-medium">Apple Music</h4>
                  <p className="text-sm text-muted">Pull releases, artwork, tracklists, and Apple Music catalog links.</p>
                </div>
                <Button variant="outline" className="shrink-0" disabled>Coming soon</Button>
              </div>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card className="mt-6">
          <CardHeader>
            <CardTitle>Add an album</CardTitle>
            <CardDescription>List your tracks manually. Upload cover art and pick a short clip of each track (up to 60 seconds) so clients can listen on your profile. Your full track stays on your device.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-sm font-medium">Album / EP title</label>
                <Input aria-label="Album / EP title" placeholder="Dawn Patterns" value={albumTitle} onChange={(e) => setAlbumTitle(e.target.value)} />
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium">Release year</label>
                <Input aria-label="Release year" type="number" value={releaseYear} onChange={(e) => setReleaseYear(e.target.value)} />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium">Cover art</label>
              <div className="flex items-center gap-3">
                {coverArt && <ProfileArtwork src={coverArt} alt="Cover art preview" sizes="64px" className="h-16 w-16 rounded-xl" />}
                <ImageUploadButton kind="cover" label={coverArt ? "Replace cover" : "Upload cover"} current={coverArt} onUploaded={setCoverArt} />
              </div>
            </div>

            <div className="space-y-3">
              <label className="block text-sm font-medium">Tracks</label>
              {tracks.map((track, i) => (
                <div key={i} className="space-y-2 rounded-xl border border-line p-3">
                  <div className="flex gap-2">
                    <Input
                      aria-label={`Track ${i + 1} title`}
                      placeholder={`Track ${i + 1} title`}
                      value={track.title}
                      onChange={(e) => updateTrack(i, "title", e.target.value)}
                      className="flex-1"
                    />
                    <Input aria-label={`Track ${i + 1} genre (optional)`}
                      placeholder="Genre (optional)"
                      value={track.genre}
                      onChange={(e) => updateTrack(i, "genre", e.target.value)}
                      className="w-40"
                    />
                    {tracks.length > 1 && (
                      <Button type="button" variant="outline" size="icon" aria-label="Remove track" onClick={() => removeTrack(i)}>
                        <X className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <AudioClipEditor hasFile={Boolean(track.previewUrl)} current={track.previewUrl} onUploaded={(url) => updateTrack(i, "previewUrl", url)} />
                    {track.previewUrl && <TrackPlayer src={track.previewUrl} title={track.title || "clip"} className="min-w-[260px] flex-1" />}
                  </div>
                </div>
              ))}
              <Button type="button" variant="outline" size="sm" onClick={addTrack}>
                <Plus className="mr-1 h-3.5 w-3.5" /> Add track
              </Button>
            </div>

            {error && <p className="text-sm text-red-600">{error}</p>}
            <Button type="button" onClick={handleSave} disabled={submitting}>
              <Plus className="mr-2 h-4 w-4" /> {submitting ? "Saving..." : "Save album"}
            </Button>
          </CardContent>
        </Card>
      )}

      <Card className="mt-6">
        <CardHeader><CardTitle>Existing releases</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {rows.length === 0 && <p className="text-sm text-muted text-center py-6">No releases yet. Add your first album above.</p>}
          {rows.map((album) => (
            <div key={album.id} className="rounded-lg border border-line p-3">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-medium">{album.title}</h4>
                  <p className="text-sm text-muted">{album.tracks.length} track{album.tracks.length !== 1 ? "s" : ""}{album.genreSlugs.length > 0 ? ` · ${album.genreSlugs.length} genre tag${album.genreSlugs.length !== 1 ? "s" : ""}` : ""}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={album.source === "spotify" ? "default" : album.source === "apple_music" ? "secondary" : "outline"}>
                    {album.source === "spotify" ? "Spotify" : album.source === "apple_music" ? "Apple Music" : "Manual"}
                  </Badge>
                  <Button variant="outline" size="sm" onClick={() => { setTagging(tagging === album.id ? null : album.id); setTagMessage(null); }}>Tags</Button>
                  <Button variant="outline" size="icon" aria-label={`Delete ${album.title}`} onClick={() => handleDelete(album.id)} disabled={deletingId === album.id}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
              {tagging === album.id && (
                <div className="mt-3 space-y-3 border-t border-line pt-3">
                  <div><p className="mb-1.5 text-xs font-medium text-muted">Release genres (they make it appear in genre searches)</p><GenreTagPicker value={album.genreSlugs} onChange={(next) => setAlbumTags(album.id, next)} /></div>
                  {album.tracks.map((t) => (
                    <div key={t.id}><p className="mb-1 text-xs text-muted">{t.title}</p><GenreTagPicker value={t.genreSlugs} onChange={(next) => setTrackTags(album.id, t.id, next)} label="track genres" /></div>
                  ))}
                  <div className="flex items-center gap-3"><Button size="sm" onClick={() => saveTags(album)}>Save tags</Button>{tagMessage && <span className="text-xs text-muted">{tagMessage}</span>}</div>
                </div>
              )}
            </div>
          ))}
        </CardContent>
      </Card>
    </>
  );
}
