"use client";

import { useState } from "react";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { MapPin, Euro, Clock } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/marketplace-fees";
import type { JobApplicationStatus } from "@/types";
import { formatDate } from "@/lib/utils";

export interface ApplicationRow {
  id: string;
  jobTitle: string;
  venueName: string;
  location: string;
  proposedFee: number | null;
  currency: string;
  status: JobApplicationStatus;
  appliedAt: string;
  bookingId: string | null;
}

const STATUS_COUNT_LABEL: Partial<Record<JobApplicationStatus, string>> = { submitted: "Sent", shortlisted: "Shortlisted", accepted: "Accepted", declined: "Not picked" };

function statusVariant(s: JobApplicationStatus) {
  if (s === "accepted") return "success" as const;
  if (s === "shortlisted") return "warning" as const;
  if (s === "submitted") return "secondary" as const;
  return "destructive" as const;
}

export function MusicianApplicationsManager({ applications }: { applications: ApplicationRow[] }) {
  const [ask, askDialog] = useConfirm();
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rows, setRows] = useState(applications);
  const [error, setError] = useState("");

  const withdraw = async (id: string) => {
    if (!(await ask({ title: "Withdraw this application?", body: "The client can no longer pick you for this open call. You can apply again while it's still open.", confirmLabel: "Withdraw application", destructive: true }))) return;
    setBusyId(id);
    setError("");
    try {
      const res = await fetch(`/api/musicians/applications/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "withdraw" }),
      });
      const json = await res.json();
      if (json.success) {
        setRows((prev) => prev.map((a) => (a.id === id ? { ...a, status: "withdrawn" } : a)));
        router.refresh();
      } else setError(json.message ?? "Unable to withdraw this application.");
    } catch {
      setError("Unable to withdraw this application. Please try again.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      {askDialog}
      {error && <p role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {(["submitted", "shortlisted", "accepted", "declined"] as JobApplicationStatus[]).map((s) => (
          <Card key={s}>
            <CardContent className="p-4 text-center">
              <p className="text-2xl font-bold text-ink">{rows.filter((a) => a.status === s).length}</p>
              <p className="text-xs text-muted">{STATUS_COUNT_LABEL[s]}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader><CardTitle>Open calls from clients</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {rows.length === 0 && <p className="py-6 text-center text-sm text-muted">None yet. <a href="/creative/jobs" className="font-medium text-brand hover:underline">Browse open calls</a></p>}
          {rows.map((app) => (
            <div key={app.id} className="rounded-xl border border-line p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <h3 className="font-semibold text-ink">{app.jobTitle}</h3>
                    <Badge variant={statusVariant(app.status)}>{app.status === "submitted" ? "Application pending" : app.status === "accepted" ? "Booking confirmed" : app.status}</Badge>
                  </div>
                  <p className="text-sm text-muted">{app.venueName}</p>
                  <div className="mt-1.5 flex flex-wrap gap-3 text-xs text-muted">
                    {app.location && <span className="flex items-center gap-1"><MapPin className="h-3 w-3" />{app.location}</span>}
                    {app.proposedFee != null && (
                      <span className="flex items-center gap-1"><Euro className="h-3 w-3" />Proposed: {formatMoney(app.proposedFee, app.currency)}</span>
                    )}
                    <span className="flex items-center gap-1"><Clock className="h-3 w-3" />Applied {formatDate(app.appliedAt)}</span>
                  </div>
                </div>
                <div className="flex gap-2">
                  {(app.status === "submitted" || app.status === "shortlisted") && (
                    <Button size="sm" variant="outline" onClick={() => withdraw(app.id)} disabled={busyId === app.id}>
                      {busyId === app.id ? "Withdrawing..." : "Withdraw"}
                    </Button>
                  )}
                  {app.status === "accepted" && app.bookingId && (
                    <Button size="sm" asChild><Link href="/creative/bookings">View Booking</Link></Button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </>
  );
}
