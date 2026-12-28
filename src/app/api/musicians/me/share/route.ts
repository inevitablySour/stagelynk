import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";

/** Records the first time a creative copies or shares their profile link, which ticks off that checklist step. */
export async function POST() {
  const session = await auth();
  if (!session?.user || session.user.role !== "musician") {
    return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  }
  const { count } = await prisma.musicianProfile.updateMany({
    where: { userId: session.user.id, profileSharedAt: null },
    data: { profileSharedAt: new Date() },
  });
  return NextResponse.json({ success: true, data: { firstShare: count === 1 } });
}
