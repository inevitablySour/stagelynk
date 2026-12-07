import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";

const bodySchema = z.object({ status: z.enum(["approved", "hidden"]) });

/** The artist approves an endorsement so it shows on their profile, or hides one. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user || session.user.role !== "musician") return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ success: false, message: "Choose approve or hide." }, { status: 400 });
  const result = await prisma.endorsement.updateMany({
    where: { id, musician: { userId: session.user.id } },
    data: { status: parsed.data.status, approvedAt: parsed.data.status === "approved" ? new Date() : null },
  });
  if (!result.count) return NextResponse.json({ success: false, message: "Endorsement not found." }, { status: 404 });
  return NextResponse.json({ success: true });
}
