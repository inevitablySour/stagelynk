import { createClient } from "@supabase/supabase-js";
import WebSocket from "ws";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url) {
  throw new Error("NEXT_PUBLIC_SUPABASE_URL is not configured");
}
if (!serviceRoleKey) {
  throw new Error("SUPABASE_SERVICE_ROLE_KEY is not configured");
}

/**
 * Server-only client. Never import this from client components - it holds the service-role key.
 * Node.js has no native WebSocket support until v22, so Realtime needs the `ws` transport explicitly.
 */
export const supabaseAdmin = createClient(url, serviceRoleKey, {
  auth: { persistSession: false },
  realtime: { transport: WebSocket as unknown as typeof globalThis.WebSocket },
});

/**
 * Tells open chat threads that a new message exists, so they fetch it. Realtime broadcast
 * channels aren't access-controlled, so the payload is only ids: never message text,
 * names or anything else private. Members load the message through the authenticated API.
 */
export async function broadcastMessage(conversationId: string, signal: { conversationId: string; messageId: string }) {
  const channel = supabaseAdmin.channel(`conversation:${conversationId}`);
  await channel.send({
    type: "broadcast",
    event: "message",
    payload: { conversationId: signal.conversationId, messageId: signal.messageId },
  });
  await supabaseAdmin.removeChannel(channel);
}
