"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Lock, Send, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabaseClient } from "@/lib/supabase-client";
import { MAX_MESSAGE_LENGTH, safeLink } from "@/lib/message-text";

interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  createdAt: string;
  masked: boolean;
}

const timeFmt = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });
const dayFmt = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });

/** Seconds between checks for new messages when the live connection isn't delivering. */
const POLL_MS = 20_000;

export function MessageThread({
  conversationId,
  currentUserId,
  otherName,
  context,
  backHref,
}: {
  conversationId: string;
  currentUserId: string;
  otherName: string;
  /** Booking details or similar, shown under the name. */
  context?: React.ReactNode;
  /** Where "back" goes on small screens. */
  backHref: string;
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [contactsHidden, setContactsHidden] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);
  const lastAt = useRef<string | null>(null);

  const seen = useRef(new Set<string>());

  const merge = useCallback((incoming: Message[], announce: boolean) => {
    const fresh = incoming.filter((m) => !seen.current.has(m.id));
    if (fresh.length === 0) return;
    fresh.forEach((m) => seen.current.add(m.id));
    const theirs = fresh.filter((m) => m.senderId !== currentUserId);
    if (announce && theirs.length > 0) setAnnouncement(`New message from ${otherName}: ${theirs[theirs.length - 1].body}`);
    const newest = fresh.reduce((max, m) => (m.createdAt > max ? m.createdAt : max), lastAt.current ?? "");
    lastAt.current = newest || lastAt.current;
    setMessages((prev) => [...prev, ...fresh].sort((x, y) => x.createdAt.localeCompare(y.createdAt)));
  }, [currentUserId, otherName]);

  const fetchNew = useCallback(async (announce: boolean) => {
    const after = lastAt.current ? `?after=${encodeURIComponent(lastAt.current)}` : "";
    const res = await fetch(`/api/conversations/${conversationId}/messages${after}`, { cache: "no-store" });
    const json = await res.json();
    if (!json.success) throw new Error(json.message);
    setContactsHidden(Boolean(json.contactsHidden));
    merge(json.data, announce);
    if (json.data.some((m: Message) => m.senderId !== currentUserId)) {
      fetch(`/api/conversations/${conversationId}/read`, { method: "POST" }).catch(() => {});
    }
  }, [conversationId, currentUserId, merge]);

  useEffect(() => {
    let cancelled = false;
    lastAt.current = null;
    seen.current = new Set();
    fetchNew(false)
      .then(() => { if (!cancelled) { setLoaded(true); setLoadError(false); } })
      .catch(() => { if (!cancelled) setLoadError(true); });
    fetch(`/api/conversations/${conversationId}/read`, { method: "POST" }).catch(() => {});

    // The live channel only says "something new"; the message itself comes from the signed-in API.
    const channel = supabaseClient
      .channel(`conversation:${conversationId}`)
      .on("broadcast", { event: "message" }, () => { fetchNew(true).catch(() => {}); })
      .subscribe();
    const poll = window.setInterval(() => {
      if (document.visibilityState === "visible") fetchNew(true).catch(() => {});
    }, POLL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(poll);
      supabaseClient.removeChannel(channel);
    };
  }, [conversationId, fetchNew]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length]);

  const send = async () => {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch(`/api/conversations/${conversationId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body }),
      });
      const json = await res.json();
      if (json.success) {
        merge([json.data], false);
        setDraft("");
      } else {
        setError(json.message ?? "That message didn't send. Try again.");
      }
    } catch {
      setError("That message didn't send. Check your connection and try again.");
    } finally {
      setSending(false);
    }
  };

  const remaining = MAX_MESSAGE_LENGTH - draft.length;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-start gap-2 border-b border-line p-4">
        <Link href={backHref} className="-ml-1 rounded-lg p-1 text-muted hover:text-ink lg:hidden" aria-label="Back to conversations">
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div className="min-w-0">
          <h2 className="truncate font-semibold text-ink">{otherName}</h2>
          {context && <div className="mt-0.5 text-xs text-muted">{context}</div>}
        </div>
      </div>

      {contactsHidden && (
        <p className="flex items-start gap-2 border-b border-line bg-surface-strong/60 px-4 py-2 text-xs text-muted">
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          Email addresses and phone numbers are hidden until the booking is paid. Keeping payment here is what protects you both if something goes wrong.
        </p>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto p-4" role="log" aria-label={`Messages with ${otherName}`}>
        {loadError && !loaded && (
          <p role="alert" className="text-sm text-red-700">
            These messages didn&apos;t load.{" "}
            <button type="button" className="font-medium underline" onClick={() => fetchNew(false).then(() => { setLoaded(true); setLoadError(false); }).catch(() => setLoadError(true))}>Try again</button>
          </p>
        )}
        {loaded && messages.length === 0 && <p className="text-center text-sm text-muted">No messages yet. Say hello to {otherName}.</p>}
        <ol className="space-y-2">
          {messages.map((m, i) => {
            const mine = m.senderId === currentUserId;
            const d = new Date(m.createdAt);
            const day = dayFmt.format(d);
            const showDay = i === 0 || dayFmt.format(new Date(messages[i - 1].createdAt)) !== day;
            return (
              <li key={m.id}>
                {showDay && <p className="my-3 text-center text-xs font-medium text-muted">{day}</p>}
                <div className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                  <div className={`max-w-[80%] rounded-2xl px-4 py-2 text-sm ${mine ? "bg-brand-fill text-on-brand" : "bg-surface-strong text-ink"}`}>
                    <span className="sr-only">{mine ? "You" : otherName}: </span>
                    <p className="whitespace-pre-wrap break-words"><MessageBody body={m.body} /></p>
                    <time dateTime={m.createdAt} className={`mt-1 block text-right text-[0.6875rem] tabular-nums ${mine ? "text-on-brand/75" : "text-muted"}`}>{timeFmt.format(d)}</time>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
        <div ref={bottomRef} />
      </div>

      {/* Announces messages that arrive while the thread is open, for screen readers. */}
      <p className="sr-only" aria-live="polite">{announcement}</p>

      <form
        className="border-t border-line p-3"
        onSubmit={(e) => { e.preventDefault(); send(); }}
      >
        {error && <p role="alert" className="mb-2 text-sm text-red-700">{error}</p>}
        <div className="flex items-end gap-2">
          <label htmlFor={`draft-${conversationId}`} className="sr-only">Message {otherName}</label>
          <textarea
            id={`draft-${conversationId}`}
            rows={1}
            value={draft}
            maxLength={MAX_MESSAGE_LENGTH}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send();
              }
            }}
            placeholder={`Message ${otherName}…`}
            className="max-h-40 min-h-11 flex-1 resize-y rounded-xl border border-field bg-surface px-3 py-2.5 text-sm text-ink placeholder:text-muted"
          />
          <Button type="submit" disabled={sending || !draft.trim()} className="h-11" aria-label="Send message">
            <Send className="h-4 w-4" aria-hidden />
          </Button>
        </div>
        <div className="mt-1.5 flex items-center justify-between gap-3 text-xs text-muted">
          <span className="flex items-center gap-1"><Lock className="h-3 w-3" aria-hidden />Encrypted when stored. Enter to send, Shift+Enter for a new line.</span>
          {remaining < 300 && <span className="tabular-nums">{remaining} left</span>}
        </div>
      </form>
    </div>
  );
}

/** Plain text with safe http(s) links. The real host is always shown, so a link can't pretend to go elsewhere. */
function MessageBody({ body }: { body: string }) {
  return (
    <>
      {body.split(/(https?:\/\/[^\s<>"]+)/g).map((part, i) => {
        if (!/^https?:\/\//.test(part)) return part;
        const link = safeLink(part);
        if (!link) return part;
        return (
          <a key={i} href={link.href} target="_blank" rel="noopener noreferrer nofollow ugc" referrerPolicy="no-referrer" className="underline underline-offset-2">
            {part}
            <span className="ml-1 text-[0.6875rem] opacity-75">({link.host})</span>
          </a>
        );
      })}
    </>
  );
}
