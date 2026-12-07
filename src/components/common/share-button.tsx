"use client";

import { useState } from "react";
import { Check, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Opens the phone/desktop share sheet when there is one, otherwise copies the link. */
export function ShareButton({ path, title, text, label = "Share", size = "sm", variant = "outline" }: {
  /** Path on this site (e.g. /artists/abc) or a full URL. */
  path: string; title: string; text?: string; label?: string; size?: "sm" | "default"; variant?: "outline" | "ghost" | "default";
}) {
  const [copied, setCopied] = useState(false);

  async function share() {
    const url = new URL(path, window.location.origin).toString();
    if (typeof navigator.share === "function") {
      try { await navigator.share({ title, text, url }); return; } catch (error) { if ((error as Error).name === "AbortError") return; }
    }
    try { await navigator.clipboard.writeText(url); } catch { window.prompt("Copy this link", url); return; }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <Button type="button" size={size} variant={variant} onClick={share} aria-live="polite">
      {copied ? <><Check className="mr-1.5 h-4 w-4" />Link copied</> : <><Share2 className="mr-1.5 h-4 w-4" />{label}</>}
    </Button>
  );
}
