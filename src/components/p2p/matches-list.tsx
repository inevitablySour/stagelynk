"use client";

import { useState } from "react";
import { useConfirm } from "@/components/ui/confirm-dialog";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MessageCircle, Check, X } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export interface MatchRow {
  id: string;
  status: "pending" | "mutual" | "declined";
  otherMusician: { id: string; stageName: string; profileImage: string | null };
  roles: string[];
  isInitiator: boolean;
  conversationId: string | null;
}

export function MatchesList({ matches }: { matches: MatchRow[] }) {
  const router = useRouter();
  const [rows, setRows] = useState(matches);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorById, setErrorById] = useState<Record<string, string>>({});
  const [ask, askDialog] = useConfirm();

  const respond = async (id: string, action: "accept" | "decline") => {
    if (action === "decline") {
      const name = rows.find((m) => m.id === id)?.otherMusician.stageName ?? "this creative";
      if (!(await ask({ title: `Decline ${name}?`, body: "They won't be able to message you through this match.", confirmLabel: "Decline", destructive: true }))) return;
    }
    setBusyId(id);
    setErrorById((prev) => { const next = { ...prev }; delete next[id]; return next; });
    try {
      const json = await fetch(`/api/p2p/matches/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      }).then((res) => res.json()).catch(() => null);
      if (json?.success) {
        setRows((prev) => prev.map((m) => (m.id === id ? { ...m, ...json.data } : m)));
        router.refresh();
      } else {
        setErrorById((prev) => ({ ...prev, [id]: json?.message ?? "That didn't go through. Try again." }));
      }
    } finally {
      setBusyId(null);
    }
  };

  if (rows.length === 0) {
    return (
      <div className="empty-state">
        <p className="text-sm text-muted">No matches yet. When you and another creative are both interested, they appear here.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {askDialog}
      {rows.map((m) => (
        <Card key={m.id}>
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div>
              <p className="font-medium text-ink"><Link href={`/artists/${m.otherMusician.id}`} className="hover:text-brand hover:underline">{m.otherMusician.stageName}</Link></p>
              {m.roles.length > 0 && <p className="mb-1 text-sm text-muted">{m.roles.slice(0, 3).join(" · ")}</p>}
              <Badge variant={m.status === "mutual" ? "success" : m.status === "declined" ? "secondary" : "warning"}>
                {m.status === "pending" ? (m.isInitiator ? "Waiting for them" : "Wants to collaborate") : m.status === "mutual" ? "Matched" : m.status === "declined" ? "Declined" : m.status}
              </Badge>
            </div>
            {m.status === "mutual" && m.conversationId && (
              <Button variant="outline" size="sm" asChild>
                <Link href={`/musician/p2p/messages?c=${m.conversationId}`}>
                  <MessageCircle className="mr-1.5 h-4 w-4" /> Message
                </Link>
              </Button>
            )}
            {m.status === "pending" && !m.isInitiator && (
              <div className="flex gap-2">
                <Button variant="outline" size="sm" aria-label={`Decline ${m.otherMusician.stageName}`} onClick={() => respond(m.id, "decline")} disabled={busyId === m.id}>
                  <X className="h-4 w-4" />
                </Button>
                <Button size="sm" aria-label={`Accept ${m.otherMusician.stageName}`} onClick={() => respond(m.id, "accept")} disabled={busyId === m.id}>
                  <Check className="h-4 w-4" />
                </Button>
              </div>
            )}
            {errorById[m.id] && <p role="alert" className="basis-full text-sm text-red-600">{errorById[m.id]}</p>}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
