import { PaymentsTestNotice } from "@/components/common/payments-test-notice";
import { redirect } from "next/navigation";
import { Sidebar } from "@/components/layout/sidebar";
import { DASHBOARD_NAV_VENUE } from "@/config";
import { auth } from "@/lib/auth";
import { PaymentMethodsManager } from "@/components/dashboard/payment-methods-manager";

export const metadata = { title: "Payment methods" };

export default async function VenuePaymentMethodsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  return (
    <div className="flex min-h-screen bg-sand-100">
      <Sidebar role="venue" navItems={DASHBOARD_NAV_VENUE} />
      <main className="flex-1 px-4 py-8 sm:px-6 lg:px-8">
        <div className="mx-auto w-full max-w-3xl">
          <h1 className="text-2xl font-bold text-ink">Payment methods</h1>
          <p className="mt-1 text-muted">
            Add a card so you can book creatives directly and confirm applicants to your open calls.
          </p>
          <PaymentsTestNotice className="mt-4" />

          <PaymentMethodsManager />
        </div>
      </main>
    </div>
  );
}
