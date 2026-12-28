"use client";

import { useState } from "react";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

export function StrikeActions({ strikeId, musicianId }: { strikeId?: string; musicianId?: string }) {
  const [ask, askDialog] = useConfirm();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function send(body: Record<string, string>, confirm: string) {
    if (!(await ask({ title: "Are you sure?", body: confirm, confirmLabel: "Yes, continue" }))) return;
    setBusy(true); setError(null);
    const json = await (await fetch("/api/admin/strikes", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json().catch(() => null);
    setBusy(false);
    if (!json?.success) { setError(json?.message ?? "That didn't work."); return; }
    router.refresh();
  }
  return (
    <span className="inline-flex flex-col gap-1">
      {askDialog}
      {strikeId && <Button size="sm" variant="outline" disabled={busy} onClick={() => send({ action: "remove-strike", strikeId }, "Remove this strike? Their account is unpaused if they're left with fewer than three.")}>Remove strike</Button>}
      {musicianId && <Button size="sm" disabled={busy} onClick={() => send({ action: "clear-pause", musicianId }, "Lift the pause on this account?")}>Lift pause</Button>}
      {error && <span role="alert" className="text-xs text-red-700">{error}</span>}
    </span>
  );
}
