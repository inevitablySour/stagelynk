import { PaymentsTestNotice } from "@/components/common/payments-test-notice";
import Link from "next/link";
import { CheckCircle2, Sparkles, Euro, Percent, Megaphone, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { P2P_PLATFORM_FEE_RATE } from "@/lib/p2p-fees";
import { Navbar } from "@/components/layout/navbar";
import { AmbientGlow } from "@/components/common/ambient-glow";
import { Footer } from "@/components/layout/footer";
import { APP_NAME } from "@/config";
import { formatMoney, calculateMarketplaceFees } from "@/lib/marketplace-fees";

export const metadata = { title: "Pricing" };

const exampleFees = [100, 300, 500, 1000].map((fee) => ({ fee, ...calculateMarketplaceFees(fee) }));

export default function PricingPage() {
  return (
    <>
      <Navbar />
      <main className="display-headings flex-1 bg-page">
        <section className="section-raised relative isolate overflow-hidden py-20 sm:py-28">
          <AmbientGlow />
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-2xl text-center mb-14">
              <h1 className="text-4xl font-bold tracking-tight text-ink sm:text-5xl">Simple, transparent pricing</h1>
              <p className="mx-auto mt-4 max-w-[60ch] text-lg text-muted">Creatives join free. {APP_NAME} takes a 5% fee on bookings, paid by the client on top of the creative’s rate. No subscriptions, no hidden costs.</p>
              <PaymentsTestNotice className="mt-6 text-left" />
            </div>

            <div className="grid gap-8 md:grid-cols-3 max-w-5xl mx-auto">
              <Card>
                <CardHeader>
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-wine-100 text-wine-600"><Sparkles className="h-5 w-5" /></div>
                  <CardTitle className="mt-3">For Creatives</CardTitle>
                  <div className="mt-2"><span className="text-4xl font-extrabold text-ink">Free</span></div>
                  <CardDescription>Always free to join and use</CardDescription>
                </CardHeader>
                <CardContent>
                  <ul className="space-y-3 mb-6">
                    {["Create your profile & portfolio", "Apply to unlimited projects", "Get discovered by clients", "Receive bookings & build your reputation", "Import your Spotify catalog and link your reels & portfolios", "Receive 100% of your quoted fee"].map((f) => (
                      <li key={f} className="flex items-start gap-2 text-sm text-muted"><CheckCircle2 className="h-4 w-4 mt-0.5 text-brand shrink-0" />{f}</li>
                    ))}
                  </ul>
                  <Button className="w-full" size="lg" asChild><Link href="/register">Join free <ArrowRight className="ml-2 h-4 w-4" /></Link></Button>
                </CardContent>
              </Card>

              <Card className="relative border-brand/35 shadow-[0_24px_65px_-36px_rgba(47,59,29,0.55)] ring-2 ring-brand">
                <div className="absolute -top-3 left-1/2 -translate-x-1/2"><Badge>How we earn</Badge></div>
                <CardHeader className="pt-8">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-fill text-on-brand"><Percent className="h-5 w-5" /></div>
                  <CardTitle className="mt-3">5% Transaction Fee</CardTitle>
                  <div className="mt-2"><span className="text-4xl font-extrabold text-ink">5%</span><span className="text-base text-muted"> per booking</span></div>
                  <CardDescription>Charged with the booking payment</CardDescription>
                </CardHeader>
                <CardContent>
                  <ul className="space-y-3 mb-6">
                    {["Charged when a booking is confirmed and paid", "Fee added on top of the creative's rate", "Payment processing fees shown separately", "Full breakdown before you confirm", "No monthly plans or commitments", "Dispute resolution built in"].map((f) => (
                      <li key={f} className="flex items-start gap-2 text-sm text-muted"><CheckCircle2 className="h-4 w-4 mt-0.5 text-brand shrink-0" />{f}</li>
                    ))}
                  </ul>
                  <Button className="w-full" size="lg" asChild><Link href="/register">Get started <ArrowRight className="ml-2 h-4 w-4" /></Link></Button>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-copper-100 text-accent-ink"><Megaphone className="h-5 w-5" /></div>
                  <CardTitle className="mt-3">Paid Boosts <Badge variant="secondary" className="ml-2 align-middle font-sans tracking-normal">Coming soon</Badge></CardTitle>
                  <div className="mt-2"><span className="text-4xl font-extrabold text-ink">Optional</span></div>
                  <CardDescription>Not available yet</CardDescription>
                </CardHeader>
                <CardContent>
                  <ul className="space-y-3 mb-6">
                    {["Planned: promote job listings in search results", "Planned: time-based or view-based packs", "Planned: views and click tracking"].map((f) => (
                      <li key={f} className="flex items-start gap-2 text-sm text-muted"><CheckCircle2 className="h-4 w-4 mt-0.5 text-brand shrink-0" />{f}</li>
                    ))}
                  </ul>
                  <Button className="w-full" size="lg" variant="outline" disabled>Coming soon</Button>
                </CardContent>
              </Card>
            </div>

            {/* Fee calculator */}
            <div className="panel-soft mt-16 mx-auto max-w-3xl p-8">
              <div className="flex items-center gap-3 mb-6"><Euro className="h-6 w-6 text-brand" /><h2 className="text-lg font-semibold text-ink">Fee calculator</h2></div>
              <p className="text-sm text-muted mb-4">See exactly what you&apos;ll pay at different booking amounts.</p>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {exampleFees.map((ex) => (
                  <div key={ex.fee} className="rounded-xl bg-surface-strong p-4">
                    <p className="text-xs text-muted mb-1">Creative&apos;s fee</p>
                    <p className="text-xl font-bold text-ink">{formatMoney(ex.fee)}</p>
                    <hr className="my-2 border-line" />
                    <div className="space-y-1 text-xs">
                      <div className="flex justify-between"><span className="text-muted">Platform fee (5%)</span><span>{formatMoney(ex.platformFeeAmount)}</span></div>
                      <div className="flex justify-between"><span className="text-muted">Processing est.</span><span>{formatMoney(ex.processorFeeEstimate)}</span></div>
                      <div className="flex justify-between font-semibold text-ink"><span>Client pays</span><span>{formatMoney(ex.totalChargeAmount)}</span></div>
                      <div className="flex justify-between font-semibold text-brand"><span>Creative receives</span><span>{formatMoney(ex.artistPayoutAmount)}</span></div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* FAQ */}
            <div className="panel-soft mt-20 mx-auto max-w-2xl p-8">
              <h2 className="text-2xl font-bold text-center text-ink mb-8">Frequently asked questions</h2>
              <div className="space-y-6">
                {[
                  { q: "Do creatives pay anything to join?", a: `No. ${APP_NAME} is completely free for creatives. You create your profile, apply to projects, and get booked at no cost.` },
                  { q: "How does the 5% fee work?", a: "The 5% platform fee is added on top of the creative's quoted rate and paid by the client. For example, if a creative quotes €500, the client pays €525 (plus processing). The creative receives their full €500." },
                  { q: "Are there any subscriptions?", a: "No mandatory subscriptions. The platform earns through the 5% transaction fee on bookings. Optional paid boosts for extra visibility are planned but not available yet." },
                  { id: "collaboration-fees", q: "How do collaboration fees work?", a: `When two creatives agree a paid deal, the one paying covers a ${(P2P_PLATFORM_FEE_RATE * 100).toFixed(1)}% platform fee plus card processing on top, so the other receives the full amount. A 50/50 split, where no money changes hands, has no fee.` },
                  { q: "What payment methods do you accept?", a: "Clients pay by credit or debit card, processed securely by Stripe. Creatives are paid out to their bank through Stripe." },
                  { q: "What are paid boosts?", a: "Paid boosts, which would let clients promote their listings in search, are planned but not available yet. Nothing is charged for them today." },
                  { q: "Can I get a refund?", a: "A request that is declined, expires or is cancelled before the creative accepts is never charged: the card hold is released. After a booking is paid, cancelling more than 14 days before the event refunds you in full, between 7 and 14 days refunds 50%, and less than 7 days before the event is not refunded. If the creative cancels because they cannot do the booking you are refunded in full. For projects with a deadline, you are refunded in full within 48 hours of acceptance if work hasn't started; after that the creative keeps a share that grows as the deadline gets closer, and delivered work can't be cancelled. If a creative delivers late, a late fee is returned to you automatically (you can waive it if you agreed to the delay), and if they miss the final date you are refunded in full for work not yet approved. Milestone projects are paid one milestone at a time, before each is started. Refunds include the platform fee for the refunded share but not payment processing fees. Problems after an event go through our dispute process, where an administrator can issue a full or partial refund." },
                  { q: "When do creatives get paid?", a: "After the event, once a short hold has passed. The hold is 7 days for new accounts on either side of a booking, 3 days once both have a few bookings without problems, and 1 day for established accounts. Part of very large bookings can be held back for up to 30 days longer. We show the payout date and the reason on every booking." },
                ].map((faq) => (
                  <div key={faq.q} id={"id" in faq ? faq.id : undefined} className="scroll-mt-24 border-b border-line pb-4 last:border-b-0 last:pb-0"><h3 className="font-medium text-ink">{faq.q}</h3><p className="mt-1 max-w-[68ch] text-sm leading-6 text-muted">{faq.a}</p></div>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
