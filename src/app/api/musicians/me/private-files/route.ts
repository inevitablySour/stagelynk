import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { privateFilesSchema } from "@/lib/private-files";

async function currentMusician() {
  const session = await auth();
  if (!session?.user || session.user.role !== "musician") return null;
  return prisma.musicianProfile.findUnique({ where: { userId: session.user.id }, select: { id: true } });
}

const ownFiles = (musicianId: string) => prisma.privateFile.findMany({
  where: { musicianId }, orderBy: { position: "asc" },
  select: { id: true, title: true, description: true, url: true },
});

export async function GET() {
  const musician = await currentMusician();
  if (!musician) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ success: true, data: await ownFiles(musician.id) });
}

/** Saves the creative's whole list of private files in their order. Files left out are removed. */
export async function PUT(request: Request) {
  const musician = await currentMusician();
  if (!musician) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  const parsed = privateFilesSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ success: false, message: parsed.error.issues[0]?.message ?? "Invalid private files." }, { status: 400 });

  const { files } = parsed.data;
  const existing = await prisma.privateFile.findMany({ where: { musicianId: musician.id }, select: { id: true } });
  const owned = new Set(existing.map((f) => f.id));
  const keep = files.filter((f) => f.id && owned.has(f.id)).map((f) => f.id!);

  await prisma.$transaction([
    prisma.privateFile.deleteMany({ where: { musicianId: musician.id, id: { notIn: keep } } }),
    ...files.map((f, position) => {
      const data = { title: f.title, description: f.description, url: f.url, position };
      return f.id && owned.has(f.id)
        ? prisma.privateFile.update({ where: { id: f.id }, data })
        : prisma.privateFile.create({ data: { ...data, musicianId: musician.id } });
    }),
  ]);
  return NextResponse.json({ success: true, data: await ownFiles(musician.id) });
}
