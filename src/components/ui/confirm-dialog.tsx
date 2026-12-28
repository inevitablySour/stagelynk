"use client";

import { useState, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

export interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** What will happen, in plain words and real amounts. */
  children?: ReactNode;
  confirmLabel: string;
  workingLabel?: string;
  cancelLabel?: string;
  /** Red confirm button for outcomes that remove, refuse or refund. */
  destructive?: boolean;
  /** Adds "This can't be undone." above the buttons. */
  irreversible?: boolean;
  /** Disable the confirm button, e.g. while a required field is empty. */
  confirmDisabled?: boolean;
  /** Runs the action. Return an error message to keep the dialog open and show it; return nothing to close. */
  onConfirm: () => Promise<string | null | void> | string | null | void;
}

/**
 * The one confirmation pattern for consequential actions (money, deletion,
 * refusal). It stays open while the action runs and shows any failure inside
 * the dialog, next to the action that caused it.
 */
export function ConfirmDialog({
  open, onOpenChange, title, children, confirmLabel, workingLabel, cancelLabel = "Go back",
  destructive, irreversible, confirmDisabled, onConfirm,
}: ConfirmDialogProps) {
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setWorking(true);
    setError(null);
    try {
      const result = await onConfirm();
      if (typeof result === "string" && result) setError(result);
      else onOpenChange(false);
    } catch {
      setError("That didn't go through. Check your connection and try again.");
    } finally {
      setWorking(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { if (working) return; if (!next) setError(null); onOpenChange(next); }}>
      <DialogContent className="max-w-md p-6">
        <DialogTitle className="text-lg font-semibold text-ink">{title}</DialogTitle>
        <DialogDescription asChild>
          <div className="mt-3 space-y-2 text-sm text-muted">
            {children}
            {irreversible && <p className="pt-1 font-medium text-ink">This can&apos;t be undone.</p>}
            {error && <p role="alert" className="text-red-600">{error}</p>}
          </div>
        </DialogDescription>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="ghost" disabled={working} onClick={() => onOpenChange(false)}>{cancelLabel}</Button>
          <Button variant={destructive ? "destructive" : "default"} disabled={working || confirmDisabled} onClick={run}>
            {working ? <><Loader2 className="mr-1.5 h-4 w-4 animate-spin" />{workingLabel ?? "Working…"}</> : confirmLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** A small "what changes" row for confirmation dialogs: label on the left, amount on the right. */
export function ConfirmRow({ label, value, strong }: { label: string; value: ReactNode; strong?: boolean }) {
  return (
    <div className={strong ? "flex justify-between border-t border-line pt-2 text-ink" : "flex justify-between"}>
      <span className={strong ? "font-semibold" : undefined}>{label}</span>
      <span className={strong ? "font-semibold tabular-nums" : "tabular-nums text-ink"}>{value}</span>
    </div>
  );
}

export interface ConfirmOptions {
  title: string;
  body?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  irreversible?: boolean;
}

/**
 * Drop-in replacement for window.confirm that uses the app's dialog:
 * `const [confirm, confirmDialog] = useConfirm();` then render `{confirmDialog}`
 * and `if (!(await confirm({ ... }))) return;`.
 */
export function useConfirm(): [(options: ConfirmOptions) => Promise<boolean>, ReactNode] {
  const [request, setRequest] = useState<(ConfirmOptions & { resolve: (ok: boolean) => void }) | null>(null);
  const confirm = (options: ConfirmOptions) => new Promise<boolean>((resolve) => setRequest({ ...options, resolve }));
  const dialog = request ? (
    <ConfirmDialog
      open
      onOpenChange={(open) => { if (!open) { request.resolve(false); setRequest(null); } }}
      title={request.title}
      confirmLabel={request.confirmLabel}
      cancelLabel={request.cancelLabel}
      destructive={request.destructive}
      irreversible={request.irreversible}
      onConfirm={() => { request.resolve(true); setRequest(null); }}
    >
      {typeof request.body === "string" ? <p>{request.body}</p> : request.body}
    </ConfirmDialog>
  ) : null;
  return [confirm, dialog];
}
