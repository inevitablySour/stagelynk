import { deleteOwnedFiles } from "@/lib/storage-cleanup";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { z } from "zod/v4";
import { unknownGenreSlugs } from "@/lib/portfolio";

const tagSchema = z.object({
  genreSlugs: z.array(z.string().min(1).max(80)).max(6),
  tracks: z.array(z.object({ id: z.string(), genreSlugs: z.array(z.string().min(1).max(80)).max(6) })).max(100).default([]),
});

/** Tags a release and its tracks with genres so they appear in genre filters. */
export async function PATCH(request: Request, { params }: { params: Promise<{ albumId: string }> }) {
  const { albumId } = await params;
  const session = await auth();
  if (!session?.user || session.user.role !== "musician") return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  const musician = await prisma.musicianProfile.findUnique({ where: { userId: session.user.id }, select: { id: true } });
  const album = musician ? await prisma.album.findFirst({ where: { id: albumId, musicianId: musician.id }, select: { id: true, tracks: { select: { id: true } } } }) : null;
  if (!album) return NextResponse.json({ success: false, message: "Album not found" }, { status: 404 });
  const parsed = tagSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ success: false, message: "Choose up to 6 genres." }, { status: 400 });
  const { genreSlugs, tracks } = parsed.data;
  const bad = await unknownGenreSlugs([...genreSlugs, ...tracks.flatMap((t) => t.genreSlugs)]);
  if (bad.length) return NextResponse.json({ success: false, message: `Unknown genre: ${bad[0]}` }, { status: 400 });
  const trackIds = new Set(album.tracks.map((t) => t.id));
  await prisma.$transaction([
    prisma.album.update({ where: { id: albumId }, data: { genreSlugs: [...new Set(genreSlugs)] } }),
    ...tracks.filter((t) => trackIds.has(t.id)).map((t) => prisma.track.update({ where: { id: t.id }, data: { genreSlugs: [...new Set(t.genreSlugs)] } })),
  ]);
  return NextResponse.json({ success: true });
}

export async function DELETE(_: Request, { params }: { params: Promise<{ albumId: string }> }) {
  const { albumId } = await params;
  const session = await auth();
  if (!session?.user || session.user.role !== "musician") {
    return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  }

  const musician = await prisma.musicianProfile.findUnique({ where: { userId: session.user.id } });
  if (!musician) {
    return NextResponse.json({ success: false, message: "Musician profile not found" }, { status: 404 });
  }

  const album = await prisma.album.findUnique({ where: { id: albumId }, include: { tracks: { select: { previewUrl: true } } } });
  if (!album || album.musicianId !== musician.id) {
    return NextResponse.json({ success: false, message: "Album not found" }, { status: 404 });
  }

  await prisma.album.delete({ where: { id: albumId } });
  await deleteOwnedFiles(session.user.id, [album.coverArt, ...album.tracks.map((t) => t.previewUrl)]);

  return NextResponse.json({ success: true });
}
