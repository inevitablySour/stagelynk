import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

/** Short open-call link: /c/<code> goes to the public open-call page. */
export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const listing = /^[a-z0-9]{4,16}$/i.test(code)
    ? await prisma.jobListing.findUnique({ where: { shareCode: code.toLowerCase() }, select: { id: true } })
    : null;
  return NextResponse.redirect(new URL(listing ? `/jobs/${listing.id}` : "/jobs", request.url), 307);
}
