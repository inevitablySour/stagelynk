import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

/** Short profile link: /a/<handle> goes to the creative's full profile. */
export async function GET(request: Request, { params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const profile = /^[a-z0-9-]{1,40}$/i.test(handle)
    ? await prisma.musicianProfile.findFirst({ where: { shareHandle: handle.toLowerCase(), user: { deletedAt: null } }, select: { id: true } })
    : null;
  return NextResponse.redirect(new URL(profile ? `/artists/${profile.id}` : "/artists", request.url), 307);
}
