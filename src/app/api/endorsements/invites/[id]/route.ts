import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";

/** Stops a link from being used. Endorsements already sent through it stay. */
export async function DELETE(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user || session.user.role !== "musician") return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  const result = await prisma.endorsementInvite.updateMany({ where: { id, musician: { userId: session.user.id }, revokedAt: null }, data: { revokedAt: new Date() } });
  if (!result.count) return NextResponse.json({ success: false, message: "Link not found." }, { status: 404 });
  return NextResponse.json({ success: true });
}
