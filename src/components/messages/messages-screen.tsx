import Link from "next/link";
import { MessageCircle } from "lucide-react";
import { listConversations } from "@/lib/conversations";
import { formatDate } from "@/lib/utils";
import { cn } from "@/lib/utils";
import { ConversationList } from "@/components/messages/conversation-list";
import { MessageThread } from "@/components/messages/message-thread";
import { PaymentChip } from "@/components/dashboard/payment-chip";

/**
 * The inbox for both roles: list on the left, conversation on the right. On small screens
 * the list shows first, and opening a conversation replaces it (with a way back).
 */
export async function MessagesScreen({
  userId,
  viewer,
  basePath,
  bookingsPath,
  activeId,
  intro,
  emptyText,
  aside,
}: {
  userId: string;
  viewer: "client" | "creative";
  basePath: string;
  bookingsPath: string;
  activeId?: string;
  intro: string;
  emptyText: string;
  /** Extra panel for the open conversation (e.g. collaboration deals). */
  aside?: (conversation: Awaited<ReturnType<typeof listConversations>>[number]) => React.ReactNode;
}) {
  const conversations = await listConversations(userId);
  const active = conversations.find((c) => c.id === activeId) ?? null;
  const asideNode = active && aside ? aside(active) : null;

  return (
    <>
      <div className={cn("mb-6", active && "hidden lg:block")}>
        <h1 className="text-2xl font-bold text-ink">Messages</h1>
        <p className="mt-1 text-muted">{intro}</p>
      </div>

      <div className={cn("grid gap-4", asideNode ? "lg:grid-cols-[18rem_minmax(0,1fr)_17rem]" : "lg:grid-cols-[20rem_minmax(0,1fr)]")}>
        <nav aria-label="Conversations" className={cn("rounded-2xl border border-line bg-surface p-2 lg:max-h-[calc(100dvh-12rem)] lg:overflow-y-auto", active && "hidden lg:block")}>
          <ConversationList conversations={conversations} activeId={active?.id} basePath={basePath} emptyText={emptyText} />
        </nav>

        <section
          aria-label="Conversation"
          className={cn(
            "h-[calc(100dvh-10rem)] min-h-[24rem] overflow-hidden rounded-2xl border border-line bg-surface lg:h-[calc(100dvh-12rem)]",
            !active && "hidden lg:block"
          )}
        >
          {active ? (
            <MessageThread
              key={active.id}
              conversationId={active.id}
              currentUserId={userId}
              otherName={active.other.name}
              backHref={basePath}
              context={
                active.booking ? (
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <Link href={`${bookingsPath}#${active.booking.id}`} className="font-medium text-ink hover:text-brand hover:underline">{active.booking.title}</Link>
                    <span>{formatDate(active.booking.eventDate)}</span>
                    <PaymentChip booking={active.booking} viewer={viewer} />
                  </span>
                ) : active.kind === "open_call" ? "Open call" : "Collaboration match"
              }
            />
          ) : (
            <div className="flex h-full flex-col items-center justify-center p-6 text-center text-muted">
              <MessageCircle className="h-8 w-8" aria-hidden />
              <p className="mt-2 text-sm">{conversations.length > 0 ? "Pick a conversation to read it." : emptyText}</p>
            </div>
          )}
        </section>

        {asideNode && <div className="hidden lg:block">{asideNode}</div>}
      </div>
    </>
  );
}
