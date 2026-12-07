import { Navbar } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
import { APP_NAME } from "@/config";

export const metadata = { title: "Terms of Service" };

export default function TermsPage() {
  return (
    <>
      <Navbar />
      <main className="flex-1 bg-page">
        <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
          <h1 className="text-3xl font-bold text-stone-900">Terms of Service</h1>
          <p className="mt-2 text-sm text-stone-500">Last updated: November 2026</p>

          <div className="mt-6 space-y-6 text-stone-600 text-sm leading-relaxed">
            <p>
              These Terms of Service (&quot;Terms&quot;) govern your access to and use of {APP_NAME}. By
              creating an account or using the platform, you agree to be bound by these Terms. If you do not
              agree, do not use {APP_NAME}.
            </p>

            <section>
              <h2 className="text-lg font-semibold text-stone-900 pt-2">1. What {APP_NAME} is</h2>
              <p>
                {APP_NAME} is a marketplace that connects independent creative professionals
                (&quot;Creatives&quot;) with venues, clients, and organisations seeking to book them
                (&quot;Clients&quot;). {APP_NAME} provides the platform, facilitates introductions, and
                processes payments between Creatives and Clients. {APP_NAME} is not a party to the agreement
                formed between a Creative and a Client for the performance of services, and does not employ,
                supervise, or control any Creative. Creatives are independent contractors engaged directly by
                Clients; nothing in these Terms creates an employment, agency, joint venture, or partnership
                relationship between {APP_NAME} and any user.
              </p>
              <p className="mt-2">
                {APP_NAME} does not guarantee the quality, safety, legality, or suitability of any
                work, service, or venue, and is not responsible for the conduct of any Creative or
                Client, on or off the platform.
              </p>
            </section>

            <section>
              <h2 className="text-lg font-semibold text-stone-900 pt-2">2. Accounts</h2>
              <p>
                You must be at least 18 years old. You must provide accurate information when creating an account and are responsible for
                maintaining the security of your credentials. Accounts must represent a real individual or
                organisation. You are responsible for all activity under your account. {APP_NAME} may
                suspend or terminate accounts that violate these Terms, provide false information, or
                present a risk to other users or to the platform.
              </p>
            </section>

            <section>
              <h2 className="text-lg font-semibold text-stone-900 pt-2">3. Fees and payments</h2>
              <p>
                {APP_NAME} charges a platform fee (currently 5%) on bookings, applied to the
                Client&apos;s payment. Payment processing fees charged by our payment processor may also
                apply and will be shown before confirmation. All payments are processed through {APP_NAME}
                &apos;s third-party payment processor; {APP_NAME} does not store full payment card details.
              </p>
              <p className="mt-2">
                When a Client&apos;s booking request is accepted by a Creative, the Client&apos;s payment
                method is charged according to the payment structure agreed for that booking: the full
                amount at acceptance; a deposit at acceptance with the balance charged about 48 hours before
                the event; or milestone payments, where the Client pays for each milestone before the Creative starts it and it is released to the Creative when the Client approves the work. The
                platform fee is calculated on, and charged with, each payment. Card payments
                are authenticated with the Client&apos;s bank (3D Secure) when the booking is requested.
                Funds are held by {APP_NAME} and released to the Creative after a clearance period
                following the scheduled event, less the platform fee and any processing fees. The clearance period depends on how established
                the accounts on both sides of the booking are: 7 days for new accounts, 3 days once an
                account has completed several bookings without disputes or chargebacks, and 1 day for
                established accounts, following whichever side is newer. For larger bookings
                {APP_NAME} may hold back part of the payout for up to 30 additional days. A chargeback,
                or a dispute decided against an account, returns that account to the longest clearance
                period. {APP_NAME} may also vary the clearance period to respond to a specific dispute
                or suspected fraud risk. The payout date and the reason for it are shown on each booking.
              </p>
              <p className="mt-2">
                Creatives may also agree collaboration deals with each other through {APP_NAME}. Cash
                collaboration deals carry a reduced platform fee (currently 2.5%), paid by the paying
                Creative on top of the agreed amount. Collaboration deals exist for Creatives working with
                each other. They may not be used to hire for, or to pay for, work on behalf of a venue or
                client, or to otherwise avoid the standard platform fee, including by operating more than
                one account. {APP_NAME} may apply the standard fee to any collaboration deal, may limit the
                volume of collaboration payments, and may suspend accounts that breach this section.
              </p>
            </section>

            <section>
              <h2 className="text-lg font-semibold text-stone-900 pt-2">4. Cancellations and refunds</h2>
              <p>
                Bookings may be cancelled by either party before the scheduled event start, subject to the
                following policy, which is applied automatically when a booking is cancelled in
                {APP_NAME}. A refund returns the booking amount and the platform fee for the refunded share.
                Payment processing fees charged by our payment processor are not refundable. The platform
                fee is only kept on amounts the Creative has earned. A Creative keeps the part of the
                payment that is not refunded, paid out after the clearance period described above.
                Payments that have not been collected yet (for example an unpaid balance or an unapproved
                milestone) are not charged after a cancellation. Milestones that were approved and paid
                are not refunded:
              </p>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                <li>More than 14 days before the event: full refund to the Client.</li>
                <li>Between 7 and 14 days before the event: 50% refund to the Client.</li>
                <li>Less than 7 days before the event: no refund, unless the Creative cancels.</li>
                <li>
                  If the Creative cancels because they cannot do the booking, the Client receives a full
                  refund of the booking amount and platform fee regardless of timing.
                </li>
                <li>
                  If the Creative cancels because of a problem with the Client, the payment is held
                  and {APP_NAME} reviews the case before deciding what is refunded and what is paid
                  out. Neither side is refunded or paid until that decision.
                </li>
              </ul>
              <p className="mt-2">
                <strong>Projects</strong> (work with a deadline instead of an event, paid as a single
                sum) follow a different schedule, because there is no event date to count back from:
              </p>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                <li>
                  Within 48 hours of the Creative accepting, if the Creative has not marked the work as
                  started: full refund to the Client.
                </li>
                <li>
                  After that, the Creative keeps a share of the payment based on how much of the time
                  between acceptance and the deadline has passed: 25% in the first quarter, 50% in the
                  second, 75% in the third and 100% after that. The rest is refunded to the Client.
                </li>
                <li>
                  The Creative can mark a project as started, and must deliver the work with a note on
                  where to find it. Once work is delivered it can no longer be cancelled. The Client can
                  approve it or report a problem. If the Client does not respond within 3 days, the
                  delivery is approved automatically and the Creative is paid, unless a dispute is open.
                </li>
                <li>
                  Milestone projects are paid milestone by milestone. The Client funds each milestone before
                  the Creative starts it, and the next one only after the one before is approved. The money
                  is held by {APP_NAME} until the Client approves the work. Approved milestones are not
                  refunded. If a Client does not fund the next milestone in time (3 days for the first,
                  7 days for later ones) the booking ends.
                </li>
                <li>
                  Late work: every project and milestone has a delivery date. If the Creative delivers
                  after it, a late fee of up to 20% of the amount is returned to the Client, growing by the
                  day over a late period set by the length of the work. After that period a second fee of
                  the same size applies, and after a further period the booking is cancelled, the Client is
                  refunded in full for work not yet approved (payment processing fees excepted) and a
                  strike is added to the Creative&apos;s account. A Creative can ask the Client for more
                  time up to twice; the late fee still counts from the original date unless the Client
                  waives it. A Client can waive a late fee at any time, and a waiver cannot be undone.
                  Three active strikes pause new bookings until {APP_NAME} reviews the account. Strikes
                  expire after 12 months.
                </li>
              </ul>
              <p className="mt-2">
                Cancellation takes effect immediately and the other party is notified by email.
                Once an event has started, a booking can no longer be cancelled and any problem is handled
                as described below.
              </p>
              <p className="mt-2">
                Requests relating to a booking <strong>after the scheduled event date has passed</strong>
                (for example, a dispute over whether a performance took place or met expectations) are not
                automatically resolved by non-response from either party. These are reviewed by
                {" "}{APP_NAME}, which may request evidence from both parties and will make a final
                determination, which may include a full refund, partial refund, or no refund.
              </p>
              <p className="mt-2">
                {APP_NAME} reserves the right, in its sole and final discretion, to approve, deny, or modify
                any refund or cancellation request, including in circumstances not addressed above.
              </p>
            </section>

            <section>
              <h2 className="text-lg font-semibold text-stone-900 pt-2">5. Chargebacks</h2>
              <p>
                If a Client disputes a charge directly with their bank or card issuer (a
                &quot;chargeback&quot;) rather than through {APP_NAME}, and the chargeback is upheld,
                {" "}{APP_NAME} will pause any payout for that booking that has not been sent while the
                chargeback is reviewed. If the chargeback is upheld and the Creative has already been paid
                out, the Creative agrees that {APP_NAME} may reverse that payout or deduct the disputed
                amount, together with any associated processor or network fees, from the Creative&apos;s
                current balance or any future payouts. If amounts owed are not recovered this way, the Creative agrees to reimburse
                {" "}{APP_NAME} directly on request. {APP_NAME} may place a hold on a Creative&apos;s payouts
                while a chargeback or dispute is pending.
              </p>
            </section>

            <section>
              <h2 className="text-lg font-semibold text-stone-900 pt-2">6. Content</h2>
              <p>
                You retain ownership of content you upload. By uploading content, you grant {APP_NAME} a
                licence to display it on the platform for the purpose of your profile, search results, and
                bookings. You confirm you have the rights to any content you upload or link to, including music,
                audio clips, images, videos, and biographical information, and that it does not infringe
                anyone else&apos;s rights. Uploaded audio is used to let visitors preview your work on your
                profile. Do not upload full releases you do not want to be streamed. Links and embedded
                players from third-party services (such as YouTube, Vimeo, SoundCloud, Mixcloud, Apple
                Music, Audiomack or Spotify) stay subject to those services&apos; own terms, and
                {" "}{APP_NAME} is not responsible for their content or availability. We may remove content
                that infringes rights or breaks these Terms, and we respond to valid takedown notices sent
                to support@indiecentral.eu.
              </p>
            </section>

            <section>
              <h2 className="text-lg font-semibold text-stone-900 pt-2">7. Taxes and payout accounts</h2>
              <p>
                Creatives are responsible for their own taxes, insurance, licences and any registrations
                needed to provide their services, and for reporting income received through {APP_NAME}.
                {" "}{APP_NAME} does not provide tax advice. To receive payouts, Creatives must set up and
                keep in good standing a payout account with our payment processor, Stripe, and agree to
                Stripe&apos;s terms for connected accounts. {APP_NAME} is not responsible for delays caused
                by identity or compliance checks run by the payment processor.
              </p>
            </section>

            <section>
              <h2 className="text-lg font-semibold text-stone-900 pt-2">8. Limitation of liability</h2>
              <p>
                To the fullest extent permitted by law, {APP_NAME}&apos;s total liability to you for any
                claim arising out of or relating to these Terms or your use of the platform will not exceed
                the greater of (a) the fees you paid to {APP_NAME} in the twelve months preceding the claim,
                or (b) €100. {APP_NAME} is not liable for indirect, incidental, special, or consequential
                damages, including lost profits or lost bookings, even if advised of the possibility of such
                damages. The platform is provided &quot;as is&quot; without warranties of any kind.
              </p>
            </section>

            <section>
              <h2 className="text-lg font-semibold text-stone-900 pt-2">9. Dispute resolution</h2>
              <p>
                Most concerns can be resolved informally by contacting {APP_NAME} support. Any dispute that
                cannot be resolved informally will be resolved by binding individual arbitration rather than
                in court, except that either party may bring an individual claim in small claims court, and
                either party may seek injunctive relief in court to prevent misuse of the platform or
                infringement of intellectual property rights. You agree to resolve disputes on an individual
                basis only; you waive any right to participate in a class, collective, or representative
                action.
              </p>
            </section>

            <section>
              <h2 className="text-lg font-semibold text-stone-900 pt-2">10. Governing law</h2>
              <p>
                These Terms are governed by the laws of the Netherlands, without regard to conflict of
                laws principles, except where mandatory local consumer protection law provides otherwise.
                (Placeholder: to be finalised once {APP_NAME}&apos;s operating entity and jurisdiction of
                incorporation are decided.)
              </p>
            </section>

            <section>
              <h2 className="text-lg font-semibold text-stone-900 pt-2">11. Changes to these Terms</h2>
              <p>
                {APP_NAME} may update these Terms from time to time. Material changes will be notified
                through the platform or by email before taking effect. Continued use of {APP_NAME} after
                changes take effect constitutes acceptance of the updated Terms.
              </p>
            </section>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
