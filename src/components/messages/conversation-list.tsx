import Link from "next/link";
import { MessageCircle } from "lucide-react";
import type { ConversationSummary } from "@/lib/conversations";
import { cn } from "@/lib/utils";

const timeFmt = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });
const dayFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

/** "14:05" today, "12 Dec" otherwise. */
export function shortWhen(iso: string, now = new Date()): string {
  const d = new Date(iso);
  return d.toDateString() === now.toDateString() ? timeFmt.format(d) : dayFmt.format(d);
}

function context(c: ConversationSummary): string {
  if (c.kind === "booking" && c.booking) return c.booking.title;
  if (c.kind === "open_call") return "Open call";
  return "Collaboration match";
}

export function ConversationList({
  conversations,
  activeId,
  basePath,
  emptyText,
}: {
  conversations: ConversationSummary[];
  activeId?: string;
  basePath: string;
  emptyText: string;
}) {
  if (conversations.length === 0) {
    return (
      <div className="px-4 py-10 text-center">
        <MessageCircle className="mx-auto h-8 w-8 text-muted" aria-hidden />
        <p className="mt-3 text-sm text-muted">{emptyText}</p>
      </div>
    );
  }

  return (
    <ul className="space-y-1" aria-label="Conversations">
      {conversations.map((c) => {
        const active = activeId === c.id;
        return (
          <li key={c.id}>
            <Link
              href={`${basePath}?c=${c.id}`}
              aria-current={active ? "true" : undefined}
              className={cn(
                "flex items-start gap-3 rounded-xl border p-3 transition-colors",
                active ? "border-brand/40 bg-brand-soft" : "border-transparent hover:bg-surface-strong"
              )}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <p className={cn("truncate text-sm text-ink", c.unreadCount > 0 ? "font-semibold" : "font-medium")}>{c.other.name}</p>
                  {c.lastMessage && <time dateTime={c.lastMessage.createdAt} className="shrink-0 text-xs tabular-nums text-muted">{shortWhen(c.lastMessage.createdAt)}</time>}
                </div>
                <p className="truncate text-xs text-muted">{context(c)}</p>
                <p className={cn("mt-0.5 truncate text-sm", c.unreadCount > 0 ? "text-ink" : "text-muted")}>
                  {c.lastMessage ? `${c.lastMessage.fromMe ? "You: " : ""}${c.lastMessage.body}` : "No messages yet"}
                </p>
              </div>
              {c.unreadCount > 0 && (
                <span className="mt-0.5 shrink-0 rounded-full bg-brand-fill px-2 py-0.5 text-xs font-semibold tabular-nums text-on-brand">
                  {c.unreadCount}<span className="sr-only"> unread</span>
                </span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
