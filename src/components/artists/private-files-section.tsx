import Link from "next/link";
import { ArrowUpRight, Lock } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { PrivateFileAccess } from "@/lib/private-files";

interface PrivateFileRow { id: string; title: string; description: string; url: string }

const hostOf = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; } };

const WHY: Record<PrivateFileAccess, string> = {
  owner: "Only you see this list. Clients see it once a booking with you is paid, and creatives once you've matched to collaborate. Everyone else sees how many files there are, not what they are.",
  booking: "Shared with you because you have a paid booking together.",
  match: "Shared with you because you've matched to collaborate.",
};

/**
 * A creative's private files on their profile. `files` must only be loaded for a
 * viewer who passed privateFileAccess(); everyone else gets `count` alone.
 */
export function PrivateFilesSection({ access, files, count, name }: { access: PrivateFileAccess | null; files: PrivateFileRow[]; count: number; name: string }) {
  if (count === 0 && access !== "owner") return null;
  const label = `${count} private ${count === 1 ? "file" : "files"}`;
  return (
    <Card id="private-files" className="profile-section">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-xl leading-tight sm:text-2xl"><Lock className="h-5 w-5 text-brand" aria-hidden />Private files</CardTitle>
        <CardDescription>
          {access ? WHY[access] : `${name} keeps ${label} (stems, demos or rough cuts) for clients once a booking is paid, and for creatives they match with to collaborate.`}
        </CardDescription>
      </CardHeader>
      {access && (
        <CardContent>
          {files.length === 0 ? (
            <p className="text-sm text-muted">No private files yet. <Link href="/musician/discography#private-files" className="font-medium text-brand hover:underline">Add one on your Portfolio page</Link>.</p>
          ) : (
            <ul className="divide-y divide-line">
              {files.map((file) => (
                <li key={file.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0 flex-1">
                    <p className="break-words font-medium text-ink">{file.title}</p>
                    {file.description && <p className="mt-0.5 break-words text-sm text-muted">{file.description}</p>}
                  </div>
                  <a href={file.url} target="_blank" rel="noopener noreferrer nofollow" referrerPolicy="no-referrer" className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-brand hover:underline">
                    Open on {hostOf(file.url)} <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
                  </a>
                </li>
              ))}
            </ul>
          )}
          {access === "owner" && files.length > 0 && <p className="mt-4 text-xs text-muted"><Link href="/musician/discography#private-files" className="font-medium text-brand hover:underline">Edit private files</Link></p>}
        </CardContent>
      )}
    </Card>
  );
}
