"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useFormSaveBar } from "@/components/common/save-bar";
import type { AvailabilitySlot } from "@/types";

type DraftSlot = Omit<AvailabilitySlot, "id"> & { id?: string };

function toDateInput(iso: string) {
  return iso.slice(0, 10);
}

export function AvailabilityManager({ initial }: { initial: AvailabilitySlot[] }) {
  const [slots, setSlots] = useState<DraftSlot[]>(initial);
  function addSlot() {
    const today = new Date().toISOString().slice(0, 10);
    setSlots((prev) => [...prev, { startDate: today, endDate: today }]);
  }

  function updateSlot(index: number, patch: Partial<DraftSlot>) {
    setSlots((prev) => prev.map((s, i) => (i === index ? { ...s, ...patch } : s)));
  }

  // Ranges that have ended stay saved but aren't shown; they can't be changed anyway.
  const today = new Date().toISOString().slice(0, 10);
  const pastCount = slots.filter((s) => toDateInput(s.endDate) && toDateInput(s.endDate) < today).length;

  function removeSlot(index: number) {
    setSlots((prev) => prev.filter((_, i) => i !== index));
  }

  useFormSaveBar("availability", slots, async (value) => {
    const res = await fetch("/api/musicians/me/availability", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slots: value.map((s) => ({ startDate: s.startDate, endDate: s.endDate })) }),
    });
    const json = await res.json();
    return json.success ? null : (json.message ?? "Unable to save availability.");
  }, setSlots);

  return (
    <Card id="availability" className="mt-6 scroll-mt-6">
      <CardHeader>
        <CardTitle>Availability</CardTitle>
        <CardDescription>
          Open date ranges when you&apos;re available for bookings. Clients can search for creatives free on a specific date.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {slots.map((slot, index) => toDateInput(slot.endDate) && toDateInput(slot.endDate) < today ? null : (
          <div key={slot.id ?? index} className="flex flex-wrap items-end gap-2 rounded-lg border border-line p-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-muted">From</label>
              <Input aria-label="From"
                type="date"
                min={today}
                value={toDateInput(slot.startDate)}
                onChange={(e) => updateSlot(index, { startDate: e.target.value })}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted">To</label>
              <Input aria-label="To"
                type="date"
                min={toDateInput(slot.startDate) || today}
                value={toDateInput(slot.endDate)}
                onChange={(e) => updateSlot(index, { endDate: e.target.value })}
              />
            </div>
            <Button type="button" variant="outline" size="sm" aria-label="Remove this date range" onClick={() => removeSlot(index)}>
              <X className="h-4 w-4" aria-hidden />
            </Button>
          </div>
        ))}

        {pastCount > 0 && <p className="text-xs text-muted">{pastCount} past date range{pastCount === 1 ? "" : "s"} hidden.</p>}
        <Button type="button" variant="outline" onClick={addSlot}>
          <Plus className="mr-2 h-4 w-4" /> Add availability window
        </Button>
      </CardContent>
    </Card>
  );
}
