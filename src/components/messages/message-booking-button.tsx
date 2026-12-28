"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Opens (or creates) the booking's conversation and goes to it. */
export function MessageBookingButton({ bookingId, name, messagesPath }: { bookingId: string; name: string; messagesPath: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const open = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/bookings/${bookingId}/conversation`, { method: "POST" });
      const json = await res.json();
      if (!json.success) { setError(json.message ?? "That didn't open. Try again."); return; }
      router.push(`${messagesPath}?c=${json.data.conversationId}`);
    } catch {
      setError("That didn't open. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="inline-flex flex-col gap-1">
      <Button type="button" size="sm" variant="outline" onClick={(e) => { e.stopPropagation(); open(); }} disabled={busy}>
        <MessageCircle className="mr-1.5 h-4 w-4" aria-hidden />
        {busy ? "Opening…" : `Message ${name}`}
      </Button>
      {error && <span role="alert" className="text-xs text-red-700">{error}</span>}
    </span>
  );
}
