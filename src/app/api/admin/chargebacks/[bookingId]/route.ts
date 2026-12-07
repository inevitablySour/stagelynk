import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { requireAdmin } from "@/lib/admin";
import { writeAuditLog } from "@/lib/audit-log";
import { EVIDENCE_FIELDS, EvidenceError, buildEvidenceDraft, disputesForBooking, saveEvidence, summarizeDispute } from "@/lib/chargeback-evidence";

/** The evidence drafted from our records, with anything already saved at Stripe taking priority. */
export async function GET(_request: Request, { params }: { params: Promise<{ bookingId: string }> }) {
  const { denied } = await requireAdmin();
  if (denied) return denied;
  const { bookingId } = await params;
  const disputes = await disputesForBooking(bookingId);
  if (disputes.length === 0) return NextResponse.json({ success: false, message: "No chargeback found for this booking." }, { status: 404 });
  const dispute = disputes[0];
  const draft = await buildEvidenceDraft(bookingId, dispute);
  if (!draft) return NextResponse.json({ success: false, message: "Booking not found." }, { status: 404 });
  const summary = summarizeDispute(dispute);
  return NextResponse.json({ success: true, data: { dispute: summary, draft: { ...draft, ...summary.evidence } } });
}

const fieldShape = Object.fromEntries(EVIDENCE_FIELDS.map((f) => [f, z.string().max(20000).optional()]));
const bodySchema = z.object({ disputeId: z.string().min(3), submit: z.boolean(), fields: z.object(fieldShape) });

/** Saves the evidence at Stripe; submitting sends it to the bank and cannot be undone. */
export async function POST(request: Request, { params }: { params: Promise<{ bookingId: string }> }) {
  const { session, denied } = await requireAdmin();
  if (denied) return denied;
  const { bookingId } = await params;
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ success: false, message: "Invalid evidence." }, { status: 400 });
  try {
    const dispute = await saveEvidence(bookingId, parsed.data.disputeId, parsed.data.fields, parsed.data.submit);
    await writeAuditLog({ event: parsed.data.submit ? "chargeback_evidence_submitted" : "chargeback_evidence_saved", category: "payment", level: "warn", actorUserId: session?.user?.id, targetType: "Booking", targetId: bookingId, metadata: { disputeId: parsed.data.disputeId } });
    return NextResponse.json({ success: true, data: dispute });
  } catch (error) {
    if (error instanceof EvidenceError) return NextResponse.json({ success: false, message: error.message }, { status: 400 });
    throw error;
  }
}
