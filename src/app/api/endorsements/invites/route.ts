import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { createInvite, endorsementDashboard, EndorsementError } from "@/lib/endorsements";
import { siteUrl } from "@/lib/site-url";

async function artist() {
  const session = await auth();
  if (!session?.user || session.user.role !== "musician") return null;
  return prisma.musicianProfile.findUnique({ where: { userId: session.user.id }, select: { id: true } });
}

/** The artist's invite links and every endorsement sent to them. */
export async function GET() {
  const me = await artist();
  if (!me) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  const { invites, endorsements } = await endorsementDashboard(me.id);
  return NextResponse.json({ success: true, data: { invites, endorsements } });
}

const createSchema = z.object({
  audience: z.enum(["members", "anyone"]),
  label: z.string().trim().max(80).default(""),
  /** Ask about one portfolio work instead of the creative's work in general. */
  workId: z.string().min(1).max(40).nullish(),
});

export async function POST(request: Request) {
  const me = await artist();
  if (!me) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ success: false, message: "Choose who can use this link." }, { status: 400 });
  if (await prisma.endorsementInvite.count({ where: { musicianId: me.id, revokedAt: null, expiresAt: { gt: new Date() } } }) >= 10) {
    return NextResponse.json({ success: false, message: "You have 10 active links. Revoke one before making another." }, { status: 400 });
  }
  try {
    const invite = await createInvite(me.id, parsed.data.audience, parsed.data.label, new Date(), parsed.data.workId);
    return NextResponse.json({ success: true, data: { id: invite.id, url: siteUrl(`/endorse/${invite.token}`) } }, { status: 201 });
  } catch (error) {
    if (error instanceof EndorsementError) return NextResponse.json({ success: false, message: error.message }, { status: error.status });
    throw error;
  }
}
