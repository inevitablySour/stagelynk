"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Lock, Plus, X } from "lucide-react";
import { useFormSaveBar } from "@/components/common/save-bar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { MAX_PRIVATE_FILES, safeExternalLink } from "@/lib/private-file-links";

export interface PrivateFileDraft { id?: string; title: string; description: string; url: string }

const empty = (): PrivateFileDraft => ({ title: "", description: "", url: "" });

/** Links kept off the public profile until a booking is paid or a collaboration match is made. */
export function PrivateFilesForm({ initial }: { initial: PrivateFileDraft[] }) {
  const [items, setItems] = useState<PrivateFileDraft[]>(initial);
  const update = (index: number, patch: Partial<PrivateFileDraft>) => setItems((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  const move = (index: number, by: -1 | 1) => setItems((prev) => {
    const target = index + by;
    if (target < 0 || target >= prev.length) return prev;
    const next = [...prev];
    [next[index], next[target]] = [next[target], next[index]];
    return next;
  });

  useFormSaveBar("private-files", items, async (value) => {
    const files = value.filter((f) => f.url.trim() || f.title.trim());
    const untitled = files.find((f) => !f.title.trim());
    if (untitled) return "Give each private file a title.";
    const bad = files.find((f) => !safeExternalLink(f.url));
    if (bad) return `Private file "${bad.title.trim()}": use a full link that starts with https://`;
    const res = await fetch("/api/musicians/me/private-files", {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ files: files.map((f) => ({ id: f.id, title: f.title.trim(), description: f.description.trim(), url: f.url.trim() })) }),
    });
    const json = await res.json();
    if (!json.success) return json.message ?? "Unable to save your private files.";
    setItems(json.data);
    return null;
  }, setItems);

  return (
    <Card id="private-files" className="mt-6 scroll-mt-6">
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Lock className="h-4 w-4 text-brand" aria-hidden />Private files</CardTitle>
        <CardDescription>
          Stems, unreleased demos or rough cuts you don&apos;t want public. Add a link to the folder or file on Google Drive, Dropbox, Frame.io or similar.
          Only clients with a paid booking with you, and creatives you&apos;ve matched with to collaborate, can see these. Everyone else sees how many you have, not what they are.
          Check the sharing setting on the file itself: anyone with the link can open it.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {items.length === 0 && <p className="text-sm text-muted">No private files yet.</p>}
        {items.map((item, index) => {
          const link = item.url.trim();
          return (
            <div key={item.id ?? `new-${index}`} className="space-y-2 rounded-xl border border-line p-3">
              <div className="flex flex-wrap gap-2">
                <Input aria-label={`Private file ${index + 1} title`} placeholder="Title (e.g. 24-bit WAV stems)" maxLength={120} value={item.title} onChange={(e) => update(index, { title: e.target.value })} className="min-w-[200px] flex-1" />
                <Button type="button" variant="outline" size="icon" aria-label="Move up" disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp className="h-4 w-4" /></Button>
                <Button type="button" variant="outline" size="icon" aria-label="Move down" disabled={index === items.length - 1} onClick={() => move(index, 1)}><ArrowDown className="h-4 w-4" /></Button>
                <Button type="button" variant="outline" size="icon" aria-label={`Remove ${item.title.trim() || `private file ${index + 1}`}`} onClick={() => setItems((prev) => prev.filter((_, i) => i !== index))}><X className="h-4 w-4" /></Button>
              </div>
              <Input aria-label={`Private file ${index + 1} link`} type="url" inputMode="url" placeholder="https://drive.google.com/…" maxLength={1000} value={item.url} onChange={(e) => update(index, { url: e.target.value })} />
              {link && !safeExternalLink(link) && <p className="text-xs text-red-700 dark:text-red-300">Use a full link that starts with https://</p>}
              <Input aria-label={`Private file ${index + 1} note`} placeholder="Who it's for (optional), e.g. for remixers and mastering engineers" maxLength={300} value={item.description} onChange={(e) => update(index, { description: e.target.value })} />
            </div>
          );
        })}
        {items.length < MAX_PRIVATE_FILES && (
          <Button type="button" variant="outline" onClick={() => setItems((prev) => [...prev, empty()])}><Plus className="mr-2 h-4 w-4" />Add a private file</Button>
        )}
      </CardContent>
    </Card>
  );
}
