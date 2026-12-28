import { APP_NAME } from "@/config";

const STEPS = {
  creative: [
    ["Get found or apply", "Clients find you in search, or you apply to their open calls."],
    ["Accept a request", "You see the date, the work and the fee before you say yes."],
    ["The client pays", `They pay when you accept, so ${APP_NAME} holds the money before the work starts.`],
    ["You get paid", "Your full agreed fee goes to your bank 1 to 7 days after the work, sooner once you have a few bookings behind you."],
  ],
  client: [
    ["Find a creative", "Search by role, place and budget, or post an open call and let them apply."],
    ["Send a request", "Say what you need, when, and the fee you're offering."],
    ["Pay when they accept", "Nothing is charged until the creative says yes. Larger jobs can be split into a deposit and the rest."],
    ["Released after the work", `${APP_NAME} holds the payment and pays the creative after the work, so you're covered if something goes wrong.`],
  ],
} as const;

/** First-run explainer, shown until the first booking exists. */
export function HowBookingWorks({ viewer }: { viewer: "creative" | "client" }) {
  return (
    <section aria-labelledby="how-booking-works" className="mb-8 rounded-2xl border border-line bg-surface p-5 sm:p-6">
      <h2 id="how-booking-works" className="text-lg font-semibold text-ink">How a booking works</h2>
      <ol className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {STEPS[viewer].map(([title, body], index) => (
          <li key={title} className="flex gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-soft text-sm font-semibold tabular-nums text-brand" aria-hidden>{index + 1}</span>
            <div>
              <p className="font-medium text-ink">{title}</p>
              <p className="mt-0.5 text-sm text-muted">{body}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
