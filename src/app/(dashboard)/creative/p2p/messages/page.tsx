import { redirect } from "next/navigation";
import { Sidebar } from "@/components/layout/sidebar";
import { DASHBOARD_NAV_MUSICIAN } from "@/config";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { MessagesScreen } from "@/components/messages/messages-screen";
import { DealsPanel } from "@/components/p2p/deals-panel";

export const metadata = { title: "Messages" };

export default async function CreativeMessagesPage({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const musician = await prisma.musicianProfile.findUnique({ where: { userId: session.user.id }, select: { id: true } });
  if (!musician) redirect("/onboarding/role");

  const { c } = await searchParams;
  const match = c ? await prisma.p2PMatch.findUnique({ where: { conversationId: c }, select: { id: true } }) : null;

  return (
    <div className="flex min-h-screen bg-sand-100">
      <Sidebar role="musician" navItems={DASHBOARD_NAV_MUSICIAN} />
      <main className="min-w-0 flex-1">
        <div className="px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <MessagesScreen
            userId={session.user.id}
            viewer="creative"
            basePath="/creative/p2p/messages"
            bookingsPath="/creative/bookings"
            activeId={c}
            intro="Clients you're booked with, creatives you've matched with, and open calls."
            emptyText="No conversations yet. A thread opens with each booking request, match or open-call application."
            aside={(conversation) =>
              match && conversation.other.musicianId ? (
                <DealsPanel matchId={match.id} otherMusicianId={conversation.other.musicianId} currentMusicianId={musician.id} />
              ) : null
            }
          />
        </div>
      </main>
    </div>
  );
}
