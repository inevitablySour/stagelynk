import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { EndorsementError, loadInvite, submitEndorsement, submitSchema } from "@/lib/endorsements";
import { getLogger } from "@/lib/logger";

const log = getLogger("api-endorsements");

/** What the endorsement page needs to show: who is asking and who may answer. */
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const loaded = await loadInvite(token);
  if ("error" in loaded) return NextResponse.json({ success: false, reason: loaded.error }, { status: 404 });
  const session = await auth();
  return NextResponse.json({ success: true, data: { artistName: loaded.invite.musician.stageName, audience: loaded.invite.audience, signedIn: Boolean(session?.user) } });
}

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const parsed = submitSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ success: false, message: parsed.error.issues[0]?.message ?? "Check your answers." }, { status: 400 });
  const session = await auth();
  try {
    await submitEndorsement(token, parsed.data, session?.user ? { id: session.user.id, name: session.user.name } : null);
    return NextResponse.json({ success: true }, { status: 201 });
  } catch (error) {
    if (error instanceof EndorsementError) return NextResponse.json({ success: false, message: error.message }, { status: error.status });
    log.error({ err: error }, "Endorsement failed");
    return NextResponse.json({ success: false, message: "That didn't go through. Please try again." }, { status: 500 });
  }
}
