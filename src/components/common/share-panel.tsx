"use client";

import { useState, useSyncExternalStore } from "react";
import { Check, Copy, Mail, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/**
 * A link to copy, the device's own share sheet, and plain links to the usual
 * apps. Nothing loads from those sites until the person clicks; each button is
 * an ordinary link to the app's own "share this" page.
 */
export function SharePanel({ url, title, text, onShared, websiteSnippet }: {
  /** Full URL to share. */
  url: string;
  title: string;
  /** Message that goes with the link. */
  text: string;
  /** Called the first time the person copies or shares, by any route. */
  onShared?: () => void;
  /** Adds a "for your website" block with a ready-made link button. */
  websiteSnippet?: { label: string };
}) {
  const [copied, setCopied] = useState<"link" | "snippet" | null>(null);
  // Only phones and some browsers have a share sheet; the server render assumes none.
  const canNativeShare = useSyncExternalStore(noSubscribe, () => typeof navigator.share === "function", () => false);

  const shared = () => onShared?.();
  async function copy(value: string, which: "link" | "snippet") {
    try { await navigator.clipboard.writeText(value); } catch { window.prompt("Copy this", value); }
    setCopied(which); shared();
    setTimeout(() => setCopied(null), 2000);
  }
  async function nativeShare() {
    try { await navigator.share({ title, text, url }); shared(); } catch { /* closed the sheet */ }
  }

  const message = `${text} ${url}`;
  const apps = [
    { name: "WhatsApp", href: `https://wa.me/?text=${encodeURIComponent(message)}` },
    { name: "Facebook", href: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}` },
    { name: "X", href: `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}` },
    { name: "LinkedIn", href: `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}` },
  ];
  const snippet = websiteSnippet
    ? `<a href="${url}" target="_blank" rel="noopener" style="display:inline-block;padding:12px 20px;border-radius:10px;background:#7e1f3c;color:#fff;font:600 16px/1.2 system-ui,sans-serif;text-decoration:none">${escapeHtml(websiteSnippet.label)}</a>`
    : null;

  return (
    <div className="@container space-y-4">
      <div className="flex flex-col gap-2 @lg:flex-row">
        <Input readOnly value={url} aria-label="Link to share" onFocus={(e) => e.currentTarget.select()} className="min-w-0 flex-1 font-medium" />
        <div className="flex gap-2">
          <Button type="button" onClick={() => copy(url, "link")} className="flex-1 @lg:flex-none" aria-live="polite">
            {copied === "link" ? <><Check className="mr-1.5 h-4 w-4" />Copied</> : <><Copy className="mr-1.5 h-4 w-4" />Copy link</>}
          </Button>
          {canNativeShare && <Button type="button" variant="outline" onClick={nativeShare} className="flex-1 @lg:flex-none"><Share2 className="mr-1.5 h-4 w-4" />Share…</Button>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {apps.map((app) => (
          <Button key={app.name} asChild variant="outline" size="sm">
            <a href={app.href} target="_blank" rel="noopener noreferrer" onClick={shared}>{app.name}</a>
          </Button>
        ))}
        <Button asChild variant="outline" size="sm">
          <a href={`mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(message)}`} onClick={shared}><Mail className="mr-1.5 h-4 w-4" />Email</a>
        </Button>
      </div>
      <p className="text-xs text-muted">For Instagram or TikTok, copy the link and add it to your bio or a story link sticker.</p>
      {snippet && (
        <div className="space-y-2 border-t border-line pt-4">
          <p className="text-sm font-medium text-ink">For your own website</p>
          <p className="text-xs text-muted">Paste this where you want a button that opens the call. It works on any site builder that accepts HTML.</p>
          <textarea readOnly value={snippet} rows={3} aria-label="Code for your website" onFocus={(e) => e.currentTarget.select()}
            className="w-full resize-none rounded-lg border border-field bg-surface px-3 py-2 font-mono text-xs text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand" />
          <Button type="button" variant="outline" size="sm" onClick={() => copy(snippet, "snippet")}>
            {copied === "snippet" ? <><Check className="mr-1.5 h-4 w-4" />Copied</> : <><Copy className="mr-1.5 h-4 w-4" />Copy code</>}
          </Button>
        </div>
      )}
    </div>
  );
}

const noSubscribe = () => () => {};

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
