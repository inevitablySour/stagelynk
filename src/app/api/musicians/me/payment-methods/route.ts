import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { stripe } from "@/lib/stripe";
import { recordCardFingerprint } from "@/lib/p2p-policy";
import { removeSavedCard } from "@/lib/saved-cards";

export async function GET() {
  const session = await auth();
  if (!session?.user || session.user.role !== "musician") {
    return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  }

  const musician = await prisma.musicianProfile.findUnique({ where: { userId: session.user.id } });
  if (!musician?.stripeCustomerId) {
    return NextResponse.json({ success: true, data: { paymentMethods: [], defaultPaymentMethodId: null } });
  }

  const [paymentMethods, customer] = await Promise.all([
    stripe.paymentMethods.list({ customer: musician.stripeCustomerId, type: "card" }),
    stripe.customers.retrieve(musician.stripeCustomerId),
  ]);

  await Promise.all(paymentMethods.data.map((pm) => recordCardFingerprint(session.user.id, "musician", pm.card?.fingerprint)));

  const defaultPaymentMethodId =
    !customer.deleted && typeof customer.invoice_settings?.default_payment_method === "string"
      ? customer.invoice_settings.default_payment_method
      : null;

  return NextResponse.json({
    success: true,
    data: {
      paymentMethods: paymentMethods.data.map((pm) => ({
        id: pm.id,
        brand: pm.card?.brand ?? "card",
        last4: pm.card?.last4 ?? "????",
        expMonth: pm.card?.exp_month,
        expYear: pm.card?.exp_year,
      })),
      defaultPaymentMethodId,
    },
  });
}

const setDefaultSchema = z.object({ paymentMethodId: z.string() });

export async function PUT(request: Request) {
  const session = await auth();
  if (!session?.user || session.user.role !== "musician") {
    return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  }

  const musician = await prisma.musicianProfile.findUnique({ where: { userId: session.user.id } });
  if (!musician?.stripeCustomerId) {
    return NextResponse.json({ success: false, message: "No payment account found." }, { status: 400 });
  }

  const parsed = setDefaultSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ success: false, message: "Invalid request." }, { status: 400 });
  }

  const paymentMethod = await stripe.paymentMethods.retrieve(parsed.data.paymentMethodId);
  if (paymentMethod.customer !== musician.stripeCustomerId) {
    return NextResponse.json({ success: false, message: "That payment method is not valid for your account." }, { status: 400 });
  }

  await stripe.customers.update(musician.stripeCustomerId, {
    invoice_settings: { default_payment_method: parsed.data.paymentMethodId },
  });

  return NextResponse.json({ success: true });
}

/** Removes a saved card, unless a booking still needs it for a later charge. */
export async function DELETE(request: Request) {
  const session = await auth();
  if (!session?.user || session.user.role !== "musician") {
    return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  }

  const musician = await prisma.musicianProfile.findUnique({ where: { userId: session.user.id } });
  if (!musician?.stripeCustomerId) {
    return NextResponse.json({ success: false, message: "No payment account found." }, { status: 400 });
  }

  const parsed = setDefaultSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ success: false, message: "Invalid request." }, { status: 400 });
  }

  try {
    const problem = await removeSavedCard(musician.stripeCustomerId, parsed.data.paymentMethodId);
    if (problem) return NextResponse.json({ success: false, message: problem }, { status: 409 });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[payment-methods] remove failed", error);
    return NextResponse.json({ success: false, message: "The card couldn't be removed right now. Try again in a moment." }, { status: 500 });
  }
}
