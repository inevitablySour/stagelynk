"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { CircleCheck, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

interface Registration {
  save: () => Promise<string | null>;
  discard: () => void;
}

interface SaveBarContextValue {
  setDirty: (id: string, dirty: boolean) => void;
  register: (id: string, registration: Registration) => () => void;
}

const SaveBarContext = createContext<SaveBarContextValue | null>(null);

/**
 * One always-visible "Save changes" bar for every form on a page. Forms
 * register with `useFormSaveBar`; the bar appears as soon as any of them
 * has unsaved edits and saves (or discards) all of them together.
 */
export function SaveBarProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const registrations = useRef(new Map<string, Registration>());
  const [dirtyIds, setDirtyIds] = useState<ReadonlySet<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [savedAt, setSavedAt] = useState<number | null>(null);

  const setDirty = useCallback((id: string, dirty: boolean) => {
    setDirtyIds((prev) => {
      if (prev.has(id) === dirty) return prev;
      const next = new Set(prev);
      if (dirty) next.add(id); else next.delete(id);
      return next;
    });
  }, []);

  const register = useCallback((id: string, registration: Registration) => {
    registrations.current.set(id, registration);
    return () => {
      registrations.current.delete(id);
      setDirtyIds((prev) => {
        if (!prev.has(id)) return prev;
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    };
  }, []);

  const saveAll = useCallback(async () => {
    setSaving(true);
    setErrors([]);
    const problems: string[] = [];
    for (const id of dirtyIds) {
      const problem = await registrations.current.get(id)?.save().catch(() => "Couldn't save right now.");
      if (problem) problems.push(problem);
    }
    setSaving(false);
    setErrors(problems);
    if (problems.length === 0) {
      setSavedAt(Date.now());
      router.refresh();
    }
  }, [dirtyIds, router]);

  const discardAll = useCallback(() => {
    for (const id of dirtyIds) registrations.current.get(id)?.discard();
    setErrors([]);
  }, [dirtyIds]);

  useEffect(() => {
    if (savedAt === null) return;
    const timer = setTimeout(() => setSavedAt(null), 2500);
    return () => clearTimeout(timer);
  }, [savedAt]);

  const hasChanges = dirtyIds.size > 0;
  useEffect(() => {
    if (!hasChanges) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasChanges]);

  const value = useMemo(() => ({ setDirty, register }), [setDirty, register]);
  const visible = hasChanges || savedAt !== null || errors.length > 0;

  return (
    <SaveBarContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        className={`pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-3 lg:pl-64 pb-[max(0.75rem,env(safe-area-inset-bottom))] transition-all duration-300 ${visible ? "translate-y-0 opacity-100" : "translate-y-6 opacity-0"}`}
      >
        {visible && (
          <div className="pointer-events-auto w-full max-w-xl rounded-2xl border border-line bg-surface p-3 shadow-2xl">
            {errors.length > 0 && <p role="alert" className="mb-2 px-1 text-sm text-red-600">{errors.join(" ")}</p>}
            <div className="flex items-center gap-3">
              <p className="flex min-w-0 flex-1 items-center gap-2 text-sm">
                {hasChanges ? (
                  <><span className="h-2 w-2 shrink-0 rounded-full bg-accent" /><span className="truncate text-ink"><span className="sm:hidden">Unsaved changes</span><span className="hidden sm:inline">You have unsaved changes</span></span></>
                ) : (
                  <><CircleCheck className="h-4 w-4 shrink-0 text-emerald-500" /><span className="text-ink">All changes saved</span></>
                )}
              </p>
              {hasChanges && (
                <>
                  <Button variant="ghost" size="sm" onClick={discardAll} disabled={saving}>Discard</Button>
                  <Button size="sm" onClick={saveAll} disabled={saving}>
                    {saving ? <><Loader2 className="mr-1.5 h-4 w-4 animate-spin" />Saving…</> : "Save changes"}
                  </Button>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </SaveBarContext.Provider>
  );
}

/**
 * Registers a form with the page's save bar. `values` is a JSON-serialisable
 * snapshot of everything the form edits; the form is "dirty" while it differs
 * from the last saved snapshot. `save` returns an error message, or null on
 * success; `reset` puts the form back to a snapshot (used by Discard).
 */
export function useFormSaveBar<T>(id: string, values: T, save: (values: T) => Promise<string | null>, reset: (snapshot: T) => void) {
  const context = useContext(SaveBarContext);
  if (!context) throw new Error("useFormSaveBar must be used inside <SaveBarProvider>");
  const { setDirty, register } = context;
  const [baseline, setBaseline] = useState(values);
  const current = JSON.stringify(values);
  const dirty = current !== JSON.stringify(baseline);

  const latest = useRef({ values, baseline, save, reset });
  useEffect(() => { latest.current = { values, baseline, save, reset }; });

  useEffect(() => register(id, {
    save: async () => {
      const { values: snapshot, save: persist } = latest.current;
      const problem = await persist(snapshot);
      if (!problem) setBaseline(snapshot);
      return problem;
    },
    discard: () => latest.current.reset(latest.current.baseline),
  }), [id, register]);

  useEffect(() => { setDirty(id, dirty); }, [id, dirty, setDirty]);

  return { dirty };
}
