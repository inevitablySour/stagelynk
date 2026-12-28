import { redirect } from "next/navigation";
import { Sidebar } from "@/components/layout/sidebar";
import { DASHBOARD_NAV_MUSICIAN } from "@/config";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import Link from "next/link";
import { MusicianApplicationsManager } from "@/components/dashboard/musician-applications-manager";
import { Badge } from "@/components/ui/badge";
import { formatMoney } from "@/lib/marketplace-fees";
import { formatDate } from "@/lib/utils";
import { EmptyState } from "@/components/dashboard/empty-state";
import { Send } from "lucide-react";

export const metadata = { title: "Applications" };

const STATUS_LABEL: Record<string, string> = { submitted: "Sent", shortlisted: "Shortlisted", accepted: "Accepted", declined: "Not selected", withdrawn: "Withdrawn" };
const STATUS_VARIANT: Record<string, "success" | "warning" | "secondary"> = { submitted: "secondary", shortlisted: "warning", accepted: "success", declined: "secondary", withdrawn: "secondary" };

export default async function MusicianApplicationsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const musician = await prisma.musicianProfile.findUnique({ where: { userId: session.user.id } });
  if (!musician) redirect("/creative");

  const [applications, projectApplications, callApplications] = await Promise.all([
    prisma.jobApplication.findMany({
      where: { musicianId: musician.id },
      include: { jobListing: { include: { venue: { select: { venueName: true } } } }, booking: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.projectApplication.findMany({
      where: { musicianId: musician.id },
      select: { id: true, status: true, proposedFee: true, createdAt: true, projectListing: { select: { title: true, currency: true, venue: { select: { venueName: true } } } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.artistOpenCallApplication.findMany({
      where: { applicantId: musician.id },
      select: { id: true, createdAt: true, conversationId: true, call: { select: { title: true, poster: { select: { stageName: true } } } } },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  return (
    <div className="flex min-h-screen bg-sand-100">
      <Sidebar role="musician" navItems={DASHBOARD_NAV_MUSICIAN} />
      <main className="flex-1 px-4 py-8 sm:px-6 lg:px-8">
        <div className="w-full">
          <div className="mb-6">
            <h1 className="text-2xl font-bold text-ink">Applications</h1>
            <p className="text-muted mt-1">Everything you&apos;ve applied for, and where each one stands.</p>
          </div>

          {applications.length + projectApplications.length + callApplications.length === 0 ? (
            <EmptyState icon={Send} title="You haven't applied to anything yet" action={{ href: "/creative/jobs", label: "Browse open calls" }}>
              When you apply to an open call or a project, it shows up here with where it stands: sent, shortlisted, or booked.
            </EmptyState>
          ) : (
          <MusicianApplicationsManager
            applications={applications.map((a) => ({
              id: a.id,
              jobTitle: a.jobListing.title,
              venueName: a.jobListing.venue.venueName,
              location: a.jobListing.location,
              proposedFee: a.proposedFee,
              currency: a.jobListing.currency,
              status: a.status,
              appliedAt: a.createdAt.toISOString(),
              bookingId: a.booking?.id ?? null,
            }))}
          />
          )}

          {projectApplications.length > 0 && (
            <section className="mt-10" aria-labelledby="project-apps">
              <h2 id="project-apps" className="text-lg font-semibold text-ink">Projects</h2>
              <ul className="mt-3 space-y-2">
                {projectApplications.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface p-3 text-sm">
                    <div className="min-w-0">
                      <Link href="/creative/projects" className="font-medium text-ink hover:text-brand hover:underline">{a.projectListing.title}</Link>
                      <p className="text-xs text-muted">{a.projectListing.venue.venueName} · applied {formatDate(a.createdAt)}{a.proposedFee != null ? ` · your fee ${formatMoney(a.proposedFee, a.projectListing.currency)}` : ""}</p>
                    </div>
                    <Badge variant={STATUS_VARIANT[a.status] ?? "secondary"}>{STATUS_LABEL[a.status] ?? a.status}</Badge>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {callApplications.length > 0 && (
            <section className="mt-10" aria-labelledby="call-apps">
              <h2 id="call-apps" className="text-lg font-semibold text-ink">Calls from other creatives</h2>
              <p className="mt-1 text-sm text-muted">These carry on in Messages with the creative who posted them.</p>
              <ul className="mt-3 space-y-2">
                {callApplications.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface p-3 text-sm">
                    <div className="min-w-0">
                      <p className="font-medium text-ink">{a.call.title}</p>
                      <p className="text-xs text-muted">{a.call.poster.stageName} · applied {formatDate(a.createdAt)}</p>
                    </div>
                    {a.conversationId && <Link href={`/creative/p2p/messages?c=${a.conversationId}`} className="text-sm font-medium text-brand hover:underline">Open conversation</Link>}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
