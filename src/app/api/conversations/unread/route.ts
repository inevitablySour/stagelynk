import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { unreadTotal } from "@/lib/conversations";

/** Unread message count for the signed-in account, for the menu badge. */
export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ success: true, data: { unread: await unreadTotal(session.user.id) } }, { headers: { "Cache-Control": "private, no-store" } });
}
