import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { requireAdmin } from "@/lib/admin";
import { prisma } from "@/lib/db";
import { clearPause, removeStrike } from "@/lib/strikes";

/** Creatives with strikes or a paused account, for review. */
export async function GET() {
  const { denied } = await requireAdmin();
  if (denied) return denied;
  const now = new Date();
  const creatives = await prisma.musicianProfile.findMany({
    where: { OR: [{ strikePausedAt: { not: null } }, { strikes: { some: { removedAt: null, expiresAt: { gt: now } } } }] },
    select: { id: true, stageName: true, strikePausedAt: true, user: { select: { email: true } }, strikes: { orderBy: { createdAt: "desc" }, select: { id: true, bookingId: true, reason: true, createdAt: true, expiresAt: true, removedAt: true } } },
  });
  return NextResponse.json({ success: true, data: creatives });
}

const bodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("remove-strike"), strikeId: z.string() }),
  z.object({ action: z.literal("clear-pause"), musicianId: z.string() }),
]);

/** Remove a strike (which lifts the pause if the creative drops under three), or lift a pause after review. */
export async function PATCH(request: Request) {
  const { session, denied } = await requireAdmin();
  if (denied) return denied;
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ success: false, message: "Invalid request." }, { status: 400 });
  const body = parsed.data;
  if (body.action === "remove-strike") {
    const strike = await prisma.creatorStrike.findUnique({ where: { id: body.strikeId } });
    if (!strike) return NextResponse.json({ success: false, message: "Strike not found." }, { status: 404 });
    if (strike.removedAt) return NextResponse.json({ success: false, message: "That strike was already removed." }, { status: 409 });
    return NextResponse.json({ success: true, data: await removeStrike(body.strikeId, session.user.id) });
  }
  const musician = await prisma.musicianProfile.findUnique({ where: { id: body.musicianId }, select: { id: true } });
  if (!musician) return NextResponse.json({ success: false, message: "Creative not found." }, { status: 404 });
  await clearPause(body.musicianId, session.user.id);
  return NextResponse.json({ success: true });
}
