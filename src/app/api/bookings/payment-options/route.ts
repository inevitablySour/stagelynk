import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { auth } from "@/lib/auth";
import { bankPaymentOffer } from "@/lib/bank-payments";
import { combineEventDateAndStartTime } from "@/lib/event-datetime";

const querySchema = z.object({
  fee: z.coerce.number().min(0),
  currency: z.string().length(3).default("EUR"),
  structure: z.enum(["full_sum", "deposit_balance", "milestone"]).default("full_sum"),
  eventDate: z.string().min(8),
  startTime: z.string().min(3),
});

/** Which ways a client can pay for a booking being set up, so the form only offers what will work. */
export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

  const parsed = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) return NextResponse.json({ success: false, message: "Invalid request" }, { status: 400 });

  const eventDate = new Date(parsed.data.eventDate);
  if (Number.isNaN(eventDate.getTime())) return NextResponse.json({ success: false, message: "Invalid date" }, { status: 400 });

  const bank = bankPaymentOffer({ fee: parsed.data.fee, currency: parsed.data.currency, structure: parsed.data.structure, eventStart: combineEventDateAndStartTime(eventDate, parsed.data.startTime) });
  return NextResponse.json({ success: true, card: true, bank });
}
