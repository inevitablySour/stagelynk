import { redirect } from "next/navigation";
import { Sidebar } from "@/components/layout/sidebar";
import { DASHBOARD_NAV_VENUE } from "@/config";
import { auth } from "@/lib/auth";
import { MessagesScreen } from "@/components/messages/messages-screen";

export const metadata = { title: "Messages" };

export default async function ClientMessagesPage({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const { c } = await searchParams;

  return (
    <div className="flex min-h-screen bg-sand-100">
      <Sidebar role="venue" navItems={DASHBOARD_NAV_VENUE} />
      <main className="min-w-0 flex-1">
        <div className="px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <MessagesScreen
            userId={session.user.id}
            viewer="client"
            basePath="/venue/messages"
            bookingsPath="/venue/bookings"
            activeId={c}
            intro="One conversation per booking, with the creative you've booked."
            emptyText="No conversations yet. Each booking request opens a conversation with that creative."
          />
        </div>
      </main>
    </div>
  );
}
