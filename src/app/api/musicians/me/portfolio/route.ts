import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { portfolioSchema, unknownGenreSlugs } from "@/lib/portfolio";

async function currentMusician() {
  const session = await auth();
  if (!session?.user || session.user.role !== "musician") return null;
  return prisma.musicianProfile.findUnique({ where: { userId: session.user.id }, select: { id: true } });
}

export async function GET() {
  const musician = await currentMusician();
  if (!musician) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  const works = await prisma.portfolioWork.findMany({ where: { musicianId: musician.id }, orderBy: { position: "asc" } });
  return NextResponse.json({ success: true, data: works });
}

/** Saves the artist's whole list of works in the order they arranged it. Works left out are removed. */
export async function PUT(request: Request) {
  const musician = await currentMusician();
  if (!musician) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  const parsed = portfolioSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ success: false, message: parsed.error.issues[0]?.message ?? "Invalid portfolio.", errors: parsed.error.flatten() }, { status: 400 });

  const { works } = parsed.data;
  const bad = await unknownGenreSlugs(works.flatMap((w) => w.genreSlugs));
  if (bad.length) return NextResponse.json({ success: false, message: `Unknown genre: ${bad[0]}` }, { status: 400 });

  const existing = await prisma.portfolioWork.findMany({ where: { musicianId: musician.id }, select: { id: true } });
  const owned = new Set(existing.map((w) => w.id));
  const keep = works.filter((w) => w.id && owned.has(w.id)).map((w) => w.id!);

  await prisma.$transaction([
    prisma.portfolioWork.deleteMany({ where: { musicianId: musician.id, id: { notIn: keep } } }),
    ...works.map((w, position) => {
      const data = { url: w.url, title: w.title, description: w.description, year: w.year, role: w.role, featured: w.featured, position, genreSlugs: [...new Set(w.genreSlugs)], formatSlugs: [...new Set(w.formatSlugs)] };
      return w.id && owned.has(w.id)
        ? prisma.portfolioWork.update({ where: { id: w.id }, data })
        : prisma.portfolioWork.create({ data: { ...data, musicianId: musician.id } });
    }),
  ]);
  const saved = await prisma.portfolioWork.findMany({ where: { musicianId: musician.id }, orderBy: { position: "asc" } });
  return NextResponse.json({ success: true, data: saved });
}
