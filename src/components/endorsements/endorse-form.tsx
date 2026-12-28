"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function EndorseForm({ token, artistName, signedIn, signedInName, workTitle }: { token: string; artistName: string; signedIn: boolean; signedInName?: string; /** Set when the link asks about one work. */ workTitle?: string }) {
  const [name, setName] = useState(signedInName ?? "");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("");
  const [relationship, setRelationship] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const res = await fetch(`/api/endorsements/invite/${token}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim() || undefined, email: signedIn ? undefined : email.trim() || undefined, role, relationship, message }),
      });
      const json = await res.json().catch(() => null);
      if (!json?.success) { setError(json?.message ?? "That didn't go through. Please try again."); return; }
      setDone(true);
    } finally { setBusy(false); }
  }

  if (done) return <p className="rounded-xl border border-line bg-surface p-5 text-sm text-ink">Thank you! Your endorsement was sent to {artistName}. It will appear on their profile once they approve it.</p>;

  return (
    <form onSubmit={submit} className="space-y-3">
      <Input aria-label="Your name" placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} />
      {!signedIn && <Input aria-label="Your email" type="email" placeholder="Your email (only the artist sees this)" value={email} onChange={(e) => setEmail(e.target.value)} required />}
      <div className="grid gap-3 sm:grid-cols-2">
        <Input aria-label="Your role" placeholder="Your role (e.g. Venue manager, Director)" value={role} onChange={(e) => setRole(e.target.value)} maxLength={80} />
        <Input aria-label="How you worked together" placeholder={workTitle ? "Your part in it, if any" : "How you worked together"} value={relationship} onChange={(e) => setRelationship(e.target.value)} maxLength={160} />
      </div>
      <textarea aria-label="Your endorsement" required minLength={20} maxLength={1200} value={message} onChange={(e) => setMessage(e.target.value)} placeholder={workTitle ? `What stood out to you about "${workTitle}"? If you worked on it, what was ${artistName} like to work with?` : `What was it like working with ${artistName}?`}
        className="min-h-32 w-full rounded-lg border border-field bg-sand-50 px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wine-500" />
      {!signedIn && <p className="text-xs text-muted">You&apos;re not signed in, so your endorsement will be shown with an asterisk as unconfirmed and off-site.</p>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <Button type="submit" disabled={busy}>{busy ? "Sending…" : "Send endorsement"}</Button>
    </form>
  );
}
