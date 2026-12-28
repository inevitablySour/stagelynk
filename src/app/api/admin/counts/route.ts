import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { adminCounts } from "@/lib/admin-counts";

export async function GET() {
  const session = await auth();
  if (!session?.user || session.user.role !== "admin") {
    return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 403 });
  }
  return NextResponse.json({ success: true, data: await adminCounts() }, { headers: { "Cache-Control": "private, no-store" } });
}
