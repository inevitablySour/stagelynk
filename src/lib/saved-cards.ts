import { prisma } from "@/lib/db";
import { stripe } from "@/lib/stripe";

/**
 * Removes a saved card from a platform customer, unless a booking still needs it.
 * Bookings pin the card they were paid with (`stripePaymentMethodId`) and charge it
 * off-session later for balances and milestones, so removing it would make those
 * charges fail. Returns a user-facing error, or null when the card was removed.
 */
export async function removeSavedCard(customerId: string, paymentMethodId: string): Promise<string | null> {
  const paymentMethod = await stripe.paymentMethods.retrieve(paymentMethodId);
  if (paymentMethod.customer !== customerId) return "That card isn't saved on your account.";

  const stillNeeded = await prisma.booking.count({
    where: {
      stripePaymentMethodId: paymentMethodId,
      OR: [
        { status: { in: ["pending", "accepted"] } },
        { status: "completed", paymentStructure: "deposit_balance", balanceChargedAt: null },
      ],
    },
  });
  if (stillNeeded > 0) {
    return stillNeeded === 1
      ? "This card is still needed for a booking that isn't fully paid yet. You can remove it once that booking is settled."
      : `This card is still needed for ${stillNeeded} bookings that aren't fully paid yet. You can remove it once they're settled.`;
  }

  await stripe.paymentMethods.detach(paymentMethodId);
  return null;
}
