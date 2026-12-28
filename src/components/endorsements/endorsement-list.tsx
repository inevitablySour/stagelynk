import { BadgeCheck } from "lucide-react";
import type { PublicEndorsement } from "@/lib/endorsements";

/** Endorsements on a profile. Ones from signed-in members are verified; off-site ones carry an asterisk. */
export function EndorsementList({ items }: { items: PublicEndorsement[] }) {
  const hasOffsite = items.some((e) => !e.verified);
  return (
    <div className="space-y-4">
      {items.map((e) => (
        <figure key={e.id} className="rounded-xl border border-line p-4">
          {e.workTitle && (
            <p className="mb-2 text-xs font-medium text-brand">
              About {e.workId ? <a href={`#work-${e.workId}`} className="underline-offset-2 hover:underline">&ldquo;{e.workTitle}&rdquo;</a> : <>&ldquo;{e.workTitle}&rdquo;</>}
            </p>
          )}
          <blockquote className="whitespace-pre-line break-words text-sm leading-6 text-ink">&ldquo;{e.message}&rdquo;</blockquote>
          <figcaption className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
            <span className="font-medium text-ink">{e.name}{!e.verified && <span aria-label="unconfirmed, off-site">*</span>}</span>
            {e.role && <span>· {e.role}</span>}
            {e.relationship && <span>· {e.relationship}</span>}
            {e.verified && <span className="inline-flex items-center gap-1 text-brand"><BadgeCheck className="h-3.5 w-3.5" />IndieCentral member</span>}
            {e.workedTogether && <span className="inline-flex items-center gap-1 text-brand"><BadgeCheck className="h-3.5 w-3.5" />Worked together here</span>}
          </figcaption>
        </figure>
      ))}
      {hasOffsite && <p className="text-xs text-muted">* Unconfirmed, off-site endorsement. The writer isn&apos;t an IndieCentral member, so we can&apos;t verify who they are. The artist approved it.</p>}
    </div>
  );
}
