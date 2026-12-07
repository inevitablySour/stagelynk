import { Navbar } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
import { APP_NAME } from "@/config";
import { RELIABILITY_MIN_BOOKINGS } from "@/lib/reliability";

export const metadata = { title: "Reliability score" };

export default function ReliabilityPage() {
  return (
    <>
      <Navbar />
      <main className="flex-1 bg-page">
        <section className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
          <h1 className="text-3xl font-bold tracking-tight text-ink">How the reliability score works</h1>
          <p className="mt-4 text-muted">The reliability score is a number from 0 to 100 that shows how dependably a creative delivers on {APP_NAME}. It is separate from star ratings, which reflect how clients felt about the work itself.</p>

          <h2 className="mt-8 text-xl font-semibold text-ink">What goes into it</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-muted">
            <li><strong className="text-ink">Delivering on time</strong> (35 points): how often work arrives by the agreed date.</li>
            <li><strong className="text-ink">How late, when late</strong> (20 points): small delays count for far less than long ones.</li>
            <li><strong className="text-ink">Following through</strong> (20 points): bookings finished instead of cancelled by the creative after the client paid.</li>
            <li><strong className="text-ink">Replying to requests</strong> (15 points): answering direct booking requests within 24 hours scores best, within 48 hours partly, and later or not at all scores nothing.</li>
            <li><strong className="text-ink">Strikes</strong> (10 points): a strike is added when work misses its final date. Each active strike takes off 5 points, and strikes expire after 12 months.</li>
          </ul>

          <h2 className="mt-8 text-xl font-semibold text-ink">Who gets a score</h2>
          <p className="mt-3 text-muted">Only creatives with at least {RELIABILITY_MIN_BOOKINGS} completed or creator-cancelled bookings in the last 12 months get a score. Newer creatives simply don&apos;t show one yet, which says nothing bad about them. Only the last 12 months count, so the score reflects how someone works now.</p>

          <h2 className="mt-8 text-xl font-semibold text-ink">What doesn&apos;t count</h2>
          <p className="mt-3 text-muted">Cancellations made by the client, delays the client agreed to and waived the late fee for, and time lost because a client was slow to pay for a milestone don&apos;t count against a creative.</p>
        </section>
      </main>
      <Footer />
    </>
  );
}
