"use client";

import { useState } from "react";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { useRouter } from "next/navigation";
import { BadgeCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ShareButton } from "@/components/common/share-button";

export interface InviteRow { id: string; label: string; audience: "members" | "anyone"; url: string; expiresAt: string; revoked: boolean; count: number; workId: string | null; workTitle: string | null }
export interface EndorsementRow { id: string; name: string; email: string | null; role: string; relationship: string; message: string; status: "pending" | "approved" | "hidden"; verified: boolean; workedTogether: boolean; createdAt: string; workTitle: string | null }
export interface WorkOption { id: string; title: string }

export function EndorsementsManager({ invites, endorsements, works = [], initialWorkId }: { invites: InviteRow[]; endorsements: EndorsementRow[]; works?: WorkOption[]; initialWorkId?: string }) {
  const [ask, askDialog] = useConfirm();
  const router = useRouter();
  const [audience, setAudience] = useState<"members" | "anyone">("members");
  const [label, setLabel] = useState("");
  const [workId, setWorkId] = useState(initialWorkId ?? "");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  async function call(url: string, method: string, body?: unknown, key = url) {
    setBusy(key); setError(null);
    try {
      const json = await (await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined })).json();
      if (!json.success) { setError(json.message ?? "That didn't work."); return null; }
      router.refresh();
      return json;
    } catch { setError("That didn't work. Try again."); return null; } finally { setBusy(null); }
  }
  async function copy(url: string, id: string) {
    try { await navigator.clipboard.writeText(url); setCopied(id); setTimeout(() => setCopied(null), 2000); } catch { window.prompt("Copy this link", url); }
  }

  const pending = endorsements.filter((e) => e.status === "pending");
  const others = endorsements.filter((e) => e.status !== "pending");
  const active = invites.filter((i) => !i.revoked && new Date(i.expiresAt) > new Date());

  const Row = ({ e }: { e: EndorsementRow }) => (
    <div className="rounded-xl border border-line p-4">
      {e.workTitle && <p className="mb-1.5 text-xs font-medium text-brand">About &ldquo;{e.workTitle}&rdquo;</p>}
      <p className="whitespace-pre-line break-words text-sm text-ink">&ldquo;{e.message}&rdquo;</p>
      <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
        <span className="font-medium text-ink">{e.name}{!e.verified && "*"}</span>
        {e.role && <span>· {e.role}</span>}{e.relationship && <span>· {e.relationship}</span>}
        {e.email && <span>· {e.email}</span>}
        {e.verified ? <span className="inline-flex items-center gap-1 text-brand"><BadgeCheck className="h-3.5 w-3.5" />Member</span> : <span>Off-site, unconfirmed</span>}
        {e.workedTogether && <span className="inline-flex items-center gap-1 text-brand"><BadgeCheck className="h-3.5 w-3.5" />Worked together here</span>}
      </p>
      <div className="mt-3 flex items-center gap-2">
        {e.status !== "approved" && <Button size="sm" disabled={busy === e.id} onClick={() => call(`/api/endorsements/${e.id}`, "PATCH", { status: "approved" }, e.id)}>Show on my profile</Button>}
        {e.status !== "hidden" && <Button size="sm" variant="outline" disabled={busy === e.id} onClick={() => call(`/api/endorsements/${e.id}`, "PATCH", { status: "hidden" }, e.id)}>{e.status === "approved" ? "Hide" : "Don't show"}</Button>}
        {e.status !== "pending" && <Badge variant={e.status === "approved" ? "success" : "secondary"}>{e.status === "approved" ? "Showing" : "Hidden"}</Badge>}
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      {askDialog}
      <Card id="ask" className="scroll-mt-32">
        <CardHeader>
          <CardTitle>Ask for an endorsement</CardTitle>
          <CardDescription>Send a link to people you&apos;ve worked with. Ask about your work in general or about one piece from your portfolio. You choose who may use the link, and nothing appears on your profile until you approve it.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-2 sm:grid-cols-2">
            {([["members", "IndieCentral members only", "They log in first. Their endorsement shows as verified."], ["anyone", "Anyone with the link", "No account needed. Their endorsement shows with an asterisk as unconfirmed and off-site."]] as const).map(([value, title, hint]) => (
              <label key={value} className={`flex cursor-pointer items-start gap-2 rounded-xl border p-3 text-sm ${audience === value ? "border-brand bg-brand-soft/40" : "border-line"}`}>
                <input type="radio" name="audience" className="mt-0.5 h-5 w-5 shrink-0" checked={audience === value} onChange={() => setAudience(value)} />
                <span><span className="block font-medium text-ink">{title}</span><span className="text-xs text-muted">{hint}</span></span>
              </label>
            ))}
          </div>
          {works.length > 0 && (
            <div>
              <label htmlFor="endorse-about" className="mb-1.5 block text-sm font-medium text-ink">What should they endorse?</label>
              <select id="endorse-about" value={workId} onChange={(e) => setWorkId(e.target.value)}
                className="h-10 w-full rounded-lg border border-field bg-surface px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
                <option value="">You and your work in general</option>
                <optgroup label="One work from your portfolio">
                  {works.map((w) => <option key={w.id} value={w.id}>{w.title}</option>)}
                </optgroup>
              </select>
              {workId && <p className="mt-1.5 text-xs text-muted">They&apos;ll see this work with its player above the form, and their endorsement shows under it on your profile.</p>}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Input aria-label="Who is this link for?" placeholder="Who is this for? (optional, only you see it)" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={80} className="min-w-[220px] flex-1" />
            <Button disabled={busy === "create"} onClick={async () => { if (await call("/api/endorsements/invites", "POST", { audience, label, workId: workId || null }, "create")) setLabel(""); }}>Create link</Button>
          </div>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          {active.length > 0 && (
            <ul className="space-y-2">
              {active.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line p-3 text-sm">
                  <span className="min-w-0"><span className="font-medium text-ink">{i.label || "Endorsement link"}</span>{i.workTitle && <span className="text-xs text-brand"> · about &ldquo;{i.workTitle}&rdquo;</span>} <span className="text-xs text-muted">· {i.audience === "members" ? "members only" : "anyone"} · {i.count} received · expires {new Date(i.expiresAt).toLocaleDateString("en-GB")}</span></span>
                  <span className="flex gap-2">
                    <Button size="sm" variant="outline" onClick={() => copy(i.url, i.id)}>{copied === i.id ? "Copied" : "Copy link"}</Button>
                    <ShareButton path={i.url} title="Endorse me on IndieCentral" text={i.workTitle ? `Could you endorse my work on "${i.workTitle}" on IndieCentral?` : "I'd really value your endorsement on IndieCentral."} variant="ghost" />
                    <Button size="sm" variant="ghost" disabled={busy === i.id} onClick={async () => { if (await ask({ title: "Turn off this link?", body: "Nobody new can endorse you with it. Endorsements already sent stay on your profile.", confirmLabel: "Turn off link", destructive: true })) call(`/api/endorsements/invites/${i.id}`, "DELETE", undefined, i.id); }}>Revoke</Button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Waiting for your approval {pending.length > 0 && <Badge className="ml-2">{pending.length}</Badge>}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {pending.length === 0 ? <p className="text-sm text-muted">Nothing waiting.</p> : pending.map((e) => <Row key={e.id} e={e} />)}
        </CardContent>
      </Card>

      {others.length > 0 && (
        <Card>
          <CardHeader><CardTitle>Reviewed</CardTitle></CardHeader>
          <CardContent className="space-y-3">{others.map((e) => <Row key={e.id} e={e} />)}</CardContent>
        </Card>
      )}
    </div>
  );
}
