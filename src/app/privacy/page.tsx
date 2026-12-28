import { Navbar } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
import { APP_NAME } from "@/config";

export const metadata = { title: "Privacy Policy" };

const h2 = "text-lg font-semibold text-ink pt-2";

export default function PrivacyPage() {
  return (
    <>
      <Navbar />
      <main className="display-headings flex-1 bg-page">
        <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
          <h1 className="text-3xl font-bold text-ink">Privacy Policy</h1>
          <p className="mt-2 text-sm text-muted">Last updated: November 2026</p>
          <div className="mt-6 space-y-4 text-muted text-sm leading-relaxed">
            <p>This policy explains what personal information {APP_NAME} collects, why, who it is shared with, and the choices you have. Questions about it can be sent to support@indiecentral.eu or through our contact page.</p>

            <h2 className={h2}>Information we collect</h2>
            <ul className="list-disc space-y-1 pl-5">
              <li><strong>Account details:</strong> your name, email address and a hashed password, or the details returned by Google or GitHub if you sign in with them.</li>
              <li><strong>Profile content you add:</strong> bio, location, photos, audio clips, links and embedded videos, rates, availability, credentials, equipment lists and releases. Most of this is shown publicly on your profile.</li>
              <li><strong>Activity on the platform:</strong> booking requests, applications, open calls, collaboration deals, reviews and the messages you send through our chat.</li>
              <li><strong>Payment information:</strong> card details are collected and processed by our payment processor, Stripe, and we do not store full card numbers. We keep transaction records, the card brand and last four digits, a card fingerprint (see below) and the status of your payout account.</li>
              <li><strong>Technical information:</strong> your IP address, browser type and a request identifier, recorded in security and audit logs.</li>
              <li><strong>Connected services:</strong> if you connect Spotify, we store the access tokens needed to import your releases until you disconnect or close your account.</li>
              <li><strong>Messages to us:</strong> anything you send through the contact form or to our support address.</li>
            </ul>

            <h2 className={h2}>Card fingerprints and fee protection</h2>
            <p>Stripe gives each payment card a fingerprint, an identifier that is the same every time that card is used but cannot be turned back into the card number. We keep it so we can tell when one card is used by accounts on both sides of a deal. This protects the platform fee that applies to bookings and is a legitimate interest of ours. It is not used for advertising.</p>

            <h2 className={h2}>How we use it and why</h2>
            <ul className="list-disc space-y-1 pl-5">
              <li>To run your account and the marketplace, including bookings, payments and payouts. This is needed to perform our contract with you.</li>
              <li>To send service emails such as booking updates, receipts, password resets and security notices.</li>
              <li>To keep the platform safe, prevent fraud and fee avoidance, and investigate disputes, based on our legitimate interests.</li>
              <li>To keep financial records and respond to legal requests, where the law requires it.</li>
              <li>To improve the service, for example by looking at how features are used, based on our legitimate interests.</li>
            </ul>
            <p>We do not sell personal data and we do not use it for third-party advertising.</p>

            <h2 className={h2}>Who we share it with</h2>
            <ul className="list-disc space-y-1 pl-5">
              <li><strong>Other users:</strong> your public profile is visible to anyone. If you book, apply or message someone, they see the details needed to work with you.</li>
              <li><strong>Service providers that process data for us:</strong> Stripe (payments and payouts), Supabase (database and file storage), Mailjet (email delivery) and our hosting provider. They may only use the data to provide their service to us.</li>
              <li><strong>Sign-in and connected providers</strong> you choose to use, such as Google, GitHub and Spotify.</li>
              <li><strong>Authorities and advisers</strong> where we are legally required to, or to protect our rights.</li>
            </ul>
            <p>Some processors may handle data outside the European Economic Area. Where they do, we rely on safeguards such as the European Commission&apos;s standard contractual clauses.</p>

            <h2 className={h2}>Cookies and similar storage</h2>
            <p>We use one essential cookie to keep you signed in and your browser&apos;s local storage to remember your light or dark theme choice. We do not use advertising or tracking cookies. If a profile shows an embedded video or music player (for example YouTube, Vimeo, SoundCloud, Mixcloud, Bandcamp, Apple Music, Audiomack or Spotify), that provider may set its own cookies when the player loads, under its own privacy policy. YouTube videos are loaded in its privacy-enhanced mode.</p>

            <h2 className={h2}>How long we keep it</h2>
            <ul className="list-disc space-y-1 pl-5">
              <li>Security and audit logs, including IP addresses, are kept for about 6 to 12 months and then deleted.</li>
              <li>When you close your account we remove your personal details, profile content, portfolio and uploaded files. Booking, payment and review records are kept, no longer linked to your name, for as long as tax, accounting and dispute rules require.</li>
              <li>Other data is kept only as long as it is needed for the purposes above.</li>
            </ul>

            <h2 className={h2}>Security</h2>
            <p>Passwords are hashed with Argon2id. Connections to our database and to the site are encrypted, and sensitive fields in audit logs are redacted. No system is perfectly secure, so please use a strong, unique password.</p>

            <h2 className={h2}>Your rights</h2>
            <p>Under the GDPR and similar laws you can ask us to access, correct, delete, restrict or export your personal data, object to processing based on our legitimate interests, and withdraw consent you have given. You can close your account yourself from Settings, or contact us and we will respond within one month. If you are unhappy with how we handle your data, you can complain to your local data protection authority.</p>

            <h2 className={h2}>Age</h2>
            <p>{APP_NAME} is for people aged 18 and over. We do not knowingly collect information from anyone younger.</p>

            <h2 className={h2}>Changes</h2>
            <p>If we make material changes to this policy we will tell you through the platform or by email before they take effect.</p>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
