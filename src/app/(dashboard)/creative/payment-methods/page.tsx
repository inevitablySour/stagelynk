import { PaymentsTestNotice } from "@/components/common/payments-test-notice";
import { redirect } from "next/navigation";
import { Sidebar } from "@/components/layout/sidebar";
import { DASHBOARD_NAV_MUSICIAN } from "@/config";
import { auth } from "@/lib/auth";
import { PaymentMethodsManager } from "@/components/dashboard/payment-methods-manager";

export const metadata = { title: "Payment methods" };

export default async function MusicianPaymentMethodsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  return (
    <div className="flex min-h-screen bg-sand-100">
      <Sidebar role="musician" navItems={DASHBOARD_NAV_MUSICIAN} />
      <main className="flex-1 px-4 py-8 sm:px-6 lg:px-8">
        <div className="mx-auto w-full max-w-3xl">
          <h1 className="text-2xl font-bold text-ink">Payment methods</h1>
          <p className="mt-1 text-muted">
            Add a card so you can pay another creative in a collaboration deal.
          </p>
          <PaymentsTestNotice className="mt-4" />

          <PaymentMethodsManager
            endpoint="/api/musicians/me/payment-methods"
            description="Used only when you're the paying side of a collaboration deal. You never need a card to be booked."
          />
        </div>
      </main>
    </div>
  );
}
