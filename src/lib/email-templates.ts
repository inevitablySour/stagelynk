import { sendEmail, MAIL_FROM } from "@/lib/mail";
import { renderEmail, renderEmailText, type EmailContent } from "@/lib/email-layout";
import { formatMoney } from "@/lib/marketplace-fees";
import { APP_NAME } from "@/config";

/** Dates in emails are written out ("19 November 2026") so they read the same in every country. */
function formatEmailDate(date: Date) {
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

function formatEmailDateTime(date: Date) {
  return `${date.toLocaleString("en-GB", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" })} UTC`;
}

function appUrl(path: string) {
  const origin = new URL(process.env.AUTH_URL ?? process.env.NEXTAUTH_URL ?? "https://www.indiecentral.eu").origin;
  return new URL(path, origin).toString();
}

interface Recipient {
  email: string;
  name?: string;
}

/** Which side of a booking the recipient is, so links go to the right dashboard. */
export type EmailRole = "client" | "creator";
const bookingsLink = (role?: EmailRole) => appUrl(role === "creator" ? "/creative/bookings" : role === "client" ? "/venue/bookings" : "/");

const SUPPORT = MAIL_FROM.support;

/** A display name made safe for subject lines and bold text: no formatting marks or line breaks, and capped. */
const plainName = (name: string) => name.replace(/[*\r\n<>]/g, "").trim().slice(0, 60) || "Someone";

interface BuiltEmail {
  /** Accounts and security mail comes from the accounts address; everything else from no-reply. */
  sender: "accounts" | "noreply";
  subject: string;
  content: EmailContent;
}

async function deliver(to: Recipient, built: BuiltEmail) {
  const from = built.sender === "accounts" ? { email: MAIL_FROM.accounts, name: `${APP_NAME} Accounts` } : { email: MAIL_FROM.noreply, name: APP_NAME };
  return sendEmail({ from, to: [to], subject: built.subject, text: renderEmailText(built.content), html: renderEmail(built.content) });
}

/**
 * Every email, described as data. The send functions below render and send
 * these, and the preview script and tests render them with sample values.
 */
export const emailBuilders = {
  profileReady: (role: "musician" | "venue"): BuiltEmail => ({
    sender: "accounts",
    subject: `Your ${APP_NAME} ${role === "venue" ? "client" : "creative"} profile is ready`,
    content: {
      eyebrow: "Account",
      heading: "Your profile is ready",
      paragraphs: ["Your account setup is complete. You can now use your dashboard and keep your public profile up to date."],
      button: { label: "Open your dashboard", url: appUrl(role === "venue" ? "/venue" : "/creative") },
    },
  }),

  passwordReset: (token: string): BuiltEmail => ({
    sender: "accounts",
    subject: `Reset your ${APP_NAME} password`,
    content: {
      eyebrow: "Security",
      heading: "Reset your password",
      paragraphs: [`We received a request to reset the password for your ${APP_NAME} account.`, "This link can be used once and expires in 30 minutes."],
      notice: { tone: "info", text: "If you didn't ask for this, you can ignore this email. Your password won't change." },
      button: { label: "Choose a new password", url: appUrl(`/reset-password?token=${encodeURIComponent(token)}`) },
    },
  }),

  passwordSetup: (token: string): BuiltEmail => ({
    sender: "accounts",
    subject: `Set a password for your ${APP_NAME} account`,
    content: {
      eyebrow: "Security",
      heading: "Set a password",
      paragraphs: [`You asked to add a password to your ${APP_NAME} account, so you can sign in with your email as well as GitHub or Google.`, "This link can be used once and expires in 30 minutes."],
      notice: { tone: "info", text: "If you didn't ask for this, ignore this email and nothing will change." },
      button: { label: "Set my password", url: appUrl(`/reset-password?token=${encodeURIComponent(token)}&setup=1`) },
    },
  }),

  passwordAdded: (): BuiltEmail => ({
    sender: "accounts",
    subject: `A password was added to your ${APP_NAME} account`,
    content: {
      eyebrow: "Security",
      heading: "Password added",
      paragraphs: ["You can now sign in with your email and password, as well as GitHub or Google. Your other sessions were signed out."],
      notice: { tone: "warning", text: `If this wasn't you, contact ${SUPPORT} right away.` },
      button: { label: "Contact support", url: appUrl("/contact") },
    },
  }),

  passwordChanged: (): BuiltEmail => ({
    sender: "accounts",
    subject: `Your ${APP_NAME} password was changed`,
    content: {
      eyebrow: "Security",
      heading: "Your password was changed",
      paragraphs: ["Your password has been changed and your other sessions were signed out."],
      notice: { tone: "warning", text: `If this wasn't you, contact ${SUPPORT} right away.` },
      button: { label: "Contact support", url: appUrl("/contact") },
    },
  }),

  welcome: (name: string | undefined, role?: "musician" | "venue"): BuiltEmail => ({
    sender: "accounts",
    subject: `Welcome to ${APP_NAME}`,
    content: {
      eyebrow: "Welcome",
      heading: `Welcome to ${APP_NAME}${name ? `, ${name}` : ""}`,
      paragraphs: [
        role === undefined
          ? "Your account has been created. Choose your profile type and complete your profile to get started."
          : role === "venue"
          ? "Your account is ready. You can now search for creative talent and start sending booking requests."
          : "Your account is ready. Build out your profile and portfolio so clients can find and book you.",
      ],
      button: { label: role ? "Go to your dashboard" : "Complete your profile", url: appUrl(role === "venue" ? "/venue" : role === "musician" ? "/creative" : "/onboarding/role") },
    },
  }),

  accountClosed: (): BuiltEmail => ({
    sender: "accounts",
    subject: `Your ${APP_NAME} account has been closed`,
    content: {
      eyebrow: "Account",
      heading: "Your account has been closed",
      paragraphs: [
        `Your account and personal information have been removed from ${APP_NAME}, including your profile and uploaded files.`,
        "Bookings, payments and reviews tied to your account stay on record for the other party and for financial and legal purposes, but are no longer linked to your name.",
      ],
      notice: { tone: "warning", text: "If you didn't ask for this, contact us right away." },
      button: { label: "Contact support", url: appUrl("/contact") },
    },
  }),

  bookingRequest: (d: { venueName: string; eventDate: Date; fee: number; currency: string }): BuiltEmail => ({
    sender: "noreply",
    subject: `New booking request from ${d.venueName}`,
    content: {
      eyebrow: "Bookings",
      heading: "You have a new booking request",
      paragraphs: [`**${d.venueName}** would like to book you. You have 48 hours to accept, decline or send a counter-offer.`],
      facts: [{ label: "Client", value: d.venueName }, { label: "Date", value: formatEmailDate(d.eventDate) }, { label: "Fee", value: formatMoney(d.fee, d.currency) }],
      button: { label: "Review request", url: appUrl("/creative/bookings") },
    },
  }),

  bookingAccepted: (d: { artistName: string; eventDate: Date; totalChargeAmount: number; currency: string; balanceDueAt?: Date | null; /** Set when the client still has to pay by bank. */ payBy?: Date | null }): BuiltEmail => ({
    sender: "noreply",
    subject: d.payBy ? `${d.artistName} accepted: pay to confirm your booking` : `${d.artistName} accepted your booking`,
    content: {
      eyebrow: "Bookings",
      heading: d.payBy ? "Pay to confirm your booking" : "Your booking is confirmed",
      paragraphs: d.payBy
        ? [`**${d.artistName}** accepted your booking request. Pay by bank before ${formatEmailDate(d.payBy)} to confirm it.`]
        : [`**${d.artistName}** accepted your booking request.${d.balanceDueAt ? ` The remaining balance will be charged on ${formatEmailDate(d.balanceDueAt)}.` : ""}`],
      facts: [
        { label: "Creative", value: d.artistName },
        { label: "Date", value: formatEmailDate(d.eventDate) },
        { label: d.payBy ? "Amount to pay" : "Charged to your card", value: formatMoney(d.totalChargeAmount, d.currency) },
        ...(d.payBy ? [{ label: "Pay before", value: formatEmailDate(d.payBy) }] : []),
        ...(d.balanceDueAt ? [{ label: "Balance charged on", value: formatEmailDate(d.balanceDueAt) }] : []),
      ],
      ...(d.payBy ? { notice: { tone: "warning" as const, text: "If the payment isn't completed in time, the booking is cancelled and nothing is charged." } } : {}),
      button: { label: d.payBy ? "Pay now" : "View booking", url: appUrl("/venue/bookings") },
    },
  }),

  workDelivered: (d: { artistName: string; projectTitle: string; note: string; approveBy: Date }): BuiltEmail => ({
    sender: "noreply",
    subject: `${d.artistName} delivered "${d.projectTitle}"`,
    content: {
      eyebrow: "Projects",
      heading: "Your project has been delivered",
      paragraphs: [`**${d.artistName}** says the work for **${d.projectTitle}** is ready.`, `Their note: ${d.note}`, `Please review it and approve it, or report a problem. If you don't respond by ${formatEmailDate(d.approveBy)}, it is approved automatically and the creative is paid.`],
      notice: { tone: "warning", text: "Once work is delivered, the booking can't be cancelled. If something is wrong, report a problem before the review window ends." },
      button: { label: "Review the work", url: appUrl("/venue/bookings") },
    },
  }),

  deliveryApproved: (d: { projectTitle: string; auto: boolean; payoutAt: Date; lateFeePercent?: number }): BuiltEmail => ({
    sender: "noreply",
    subject: `"${d.projectTitle}" was approved`,
    content: {
      eyebrow: "Projects",
      heading: "Your delivery was approved",
      paragraphs: [d.auto ? `The client didn't respond within the review window, so **${d.projectTitle}** was approved automatically.` : `The client approved **${d.projectTitle}**.`, ...(d.lateFeePercent ? [`Because the work was late, a late fee of ${Math.round(d.lateFeePercent * 100)}% was returned to the client.`] : []), `Your payout is expected on ${formatEmailDate(d.payoutAt)}.`],
      button: { label: "View your bookings", url: appUrl("/creative/bookings") },
    },
  }),

  extensionRequest: (d: { artistName: string; title: string; currentDue: Date; newDate: Date; reason: string; round: number }): BuiltEmail => ({
    sender: "noreply",
    subject: `${d.artistName} asked for more time on "${d.title}"`,
    content: {
      eyebrow: "Projects",
      heading: "More time requested",
      paragraphs: [`**${d.artistName}** asked to move the deadline for **${d.title}** from ${formatEmailDate(d.currentDue)} to ${formatEmailDate(d.newDate)}.`, `Their reason: ${d.reason}`, d.round === 2 ? "This is their second and last request. If the work is still late after this date, you'll be refunded in full." : "You can accept it, accept it and waive the late fee, or decline it."],
      notice: { tone: "info", text: "A late fee is taken automatically and returned to you if the work arrives after the original date. Waiving it is up to you." },
      button: { label: "Respond", url: appUrl("/venue/bookings") },
    },
  }),

  extensionDecision: (d: { title: string; accepted: boolean; newDate: Date; waived: boolean }): BuiltEmail => ({
    sender: "noreply",
    subject: d.accepted ? `More time approved for "${d.title}"` : `More time declined for "${d.title}"`,
    content: {
      eyebrow: "Projects",
      heading: d.accepted ? "Extra time approved" : "Extra time declined",
      paragraphs: d.accepted
        ? [`The client approved your new date of ${formatEmailDate(d.newDate)} for **${d.title}**.`, d.waived ? "They also waived the late fee for this period." : "A late fee still applies if you deliver after the original date, unless the client waives it. If you're still late after the new date, the fee doubles."]
        : [`The client declined your request for more time on **${d.title}**. The original deadline still stands.`],
      button: { label: "View your bookings", url: appUrl("/creative/bookings") },
    },
  }),

  strikeIssued: (d: { title: string; activeStrikes: number; paused: boolean }): BuiltEmail => ({
    sender: "noreply",
    subject: "A strike was added to your account",
    content: {
      eyebrow: "Account",
      heading: "A strike was added to your account",
      paragraphs: [`You didn't deliver **${d.title}** by the final date, so the booking was cancelled, the client was refunded in full and a strike was recorded.`, `You have ${d.activeStrikes} active ${d.activeStrikes === 1 ? "strike" : "strikes"}. Strikes expire after 12 months.`, d.paused ? "With three active strikes, new bookings are paused until our team reviews your account." : "Three active strikes pause new bookings until our team reviews your account."],
      notice: { tone: "warning", text: "If you think this was a mistake, contact support and we'll look at it." },
      button: { label: "Contact support", url: appUrl("/contact") },
    },
  }),

  bankPaymentReminder: (d: { artistName: string; eventDate: Date; totalChargeAmount: number; currency: string; payBy: Date }): BuiltEmail => ({
    sender: "noreply",
    subject: `Reminder: pay for your booking with ${d.artistName}`,
    content: {
      eyebrow: "Bookings",
      heading: "Your booking still needs payment",
      paragraphs: [`Your booking with **${d.artistName}** isn't confirmed until you pay. The payment window closes on ${formatEmailDate(d.payBy)}.`],
      facts: [
        { label: "Creative", value: d.artistName },
        { label: "Date", value: formatEmailDate(d.eventDate) },
        { label: "Amount to pay", value: formatMoney(d.totalChargeAmount, d.currency) },
        { label: "Pay before", value: formatEmailDate(d.payBy) },
      ],
      notice: { tone: "warning", text: "If you don't pay in time, the booking is cancelled and the creative is released." },
      button: { label: "Pay now", url: appUrl("/venue/bookings") },
    },
  }),

  bankPaymentExpired: (d: { artistName: string; eventDate: Date; recipientRole: "client" | "creator" }): BuiltEmail => ({
    sender: "noreply",
    subject: d.recipientRole === "client" ? `Your booking with ${d.artistName} was cancelled` : `A booking was cancelled because it wasn't paid`,
    content: {
      eyebrow: "Bookings",
      heading: "Booking cancelled: not paid in time",
      paragraphs: d.recipientRole === "client"
        ? [`The payment for your booking with **${d.artistName}** on ${formatEmailDate(d.eventDate)} wasn't completed in time, so the booking was cancelled. Nothing was charged.`]
        : [`The client didn't pay for your booking on ${formatEmailDate(d.eventDate)} in time, so it was cancelled and the date is free again.`],
      button: { label: d.recipientRole === "client" ? "Find more creatives" : "View your bookings", url: appUrl(d.recipientRole === "client" ? "/artists" : "/creative/bookings") },
    },
  }),

  bookingDeclined: (d: { artistName: string; eventDate: Date }): BuiltEmail => ({
    sender: "noreply",
    subject: `${d.artistName} declined your booking request`,
    content: {
      eyebrow: "Bookings",
      heading: "Booking request declined",
      paragraphs: [`**${d.artistName}** declined your booking request for ${formatEmailDate(d.eventDate)}.`, "No payment was taken and the hold on your card has been released. You can find another creative to book instead."],
      button: { label: "Find more creatives", url: appUrl("/artists") },
    },
  }),

  bookingCancelled: (d: {
    otherPartyName: string;
    eventDate: Date;
    currency?: string;
    /** What goes back to the client, when money moved. */
    refundAmount?: number;
    /** What the creator still earns, when the cancellation came too late for a full refund. */
    creatorEarns?: number;
    creatorPayoutAt?: Date | null;
    recipientRole?: EmailRole;
  }): BuiltEmail => {
    const currency = d.currency ?? "EUR";
    const paragraphs = [`Your booking with **${d.otherPartyName}** for ${formatEmailDate(d.eventDate)} has been cancelled.`];
    const facts = [{ label: "Booking with", value: d.otherPartyName }, { label: "Date", value: formatEmailDate(d.eventDate) }];
    if (d.recipientRole === "client" && d.refundAmount !== undefined) {
      if (d.refundAmount > 0) {
        paragraphs.push("Your refund is on its way to your card. It can take 5 to 10 business days to show up. Payment processing fees are not refundable.");
        facts.push({ label: "Refund", value: formatMoney(d.refundAmount, currency) });
      } else {
        paragraphs.push("Under the cancellation policy no refund is due for this booking.");
      }
    } else if (d.recipientRole === "creator" && d.creatorEarns !== undefined && d.creatorEarns > 0) {
      paragraphs.push("The cancellation came too late for a full refund, so you still receive your earnings for this booking.");
      facts.push({ label: "You receive", value: formatMoney(d.creatorEarns, currency) });
      if (d.creatorPayoutAt) facts.push({ label: "Payout from", value: formatEmailDate(d.creatorPayoutAt) });
    }
    return {
      sender: "noreply",
      subject: "A booking has been cancelled",
      content: { eyebrow: "Bookings", heading: "Booking cancelled", paragraphs, facts, button: { label: "View bookings", url: bookingsLink(d.recipientRole) } },
    };
  },

  paymentFailed: (d: { artistName: string; eventDate: Date }): BuiltEmail => ({
    sender: "noreply",
    subject: "We couldn't process your booking payment",
    content: {
      eyebrow: "Payments",
      heading: "Payment couldn't be processed",
      paragraphs: [`**${d.artistName}** tried to accept your booking for ${formatEmailDate(d.eventDate)}, but your payment method was declined. The booking has not been confirmed.`],
      notice: { tone: "warning", text: "Please check your card details or add another card, then ask the creative to accept again." },
      button: { label: "Review payment details", url: appUrl("/venue/payment-methods") },
    },
  }),

  payoutReleased: (d: { venueName: string; amount: number; currency: string }): BuiltEmail => ({
    sender: "accounts",
    subject: "Your payout has been sent",
    content: {
      eyebrow: "Payments",
      heading: "Your payout is on its way",
      paragraphs: ["A payout has been sent to your connected Stripe account. When it reaches your bank depends on your Stripe payout schedule."],
      facts: [{ label: "Amount", value: formatMoney(d.amount, d.currency) }, { label: "Booking with", value: d.venueName }],
      button: { label: "View payouts", url: appUrl("/creative/payouts") },
    },
  }),

  jobApplicationReceived: (d: { artistName: string; jobTitle: string }): BuiltEmail => ({
    sender: "noreply",
    subject: `New application for "${d.jobTitle}"`,
    content: {
      eyebrow: "Open calls",
      heading: "New application received",
      paragraphs: [`**${d.artistName}** applied to your listing **${d.jobTitle}**.`],
      button: { label: "Review application", url: appUrl("/venue/jobs") },
    },
  }),

  jobApplicationStatus: (d: { jobTitle: string; venueName: string; status: "accepted" | "declined" }): BuiltEmail => {
    const accepted = d.status === "accepted";
    return {
      sender: "noreply",
      subject: accepted ? `You were accepted for "${d.jobTitle}"` : `Update on your application for "${d.jobTitle}"`,
      content: {
        eyebrow: "Applications",
        heading: accepted ? "Your application was accepted" : "An update on your application",
        paragraphs: [accepted ? `**${d.venueName}** accepted your application for **${d.jobTitle}**.` : `**${d.venueName}** has decided not to go ahead with your application for **${d.jobTitle}**. Keep an eye on new open calls, there are more coming.`],
        button: { label: "View applications", url: appUrl("/creative/applications") },
      },
    };
  },

  disputeFiled: (d: { otherPartyName: string; bookingTitle: string; reason: string; responseDeadline: Date; recipientRole?: EmailRole }): BuiltEmail => ({
    sender: "noreply",
    subject: `${d.otherPartyName} filed a dispute on "${d.bookingTitle}"`,
    content: {
      eyebrow: "Disputes",
      heading: "A dispute was filed on your booking",
      paragraphs: [`**${d.otherPartyName}** reported a problem with **${d.bookingTitle}**. Their reason:`, d.reason],
      facts: [{ label: "Respond by", value: formatEmailDateTime(d.responseDeadline) }],
      notice: { tone: "warning", text: "Please respond before the deadline. If there is no response, the dispute may go to our team for a decision." },
      button: { label: "View booking", url: bookingsLink(d.recipientRole) },
    },
  }),

  disputeResolved: (d: { bookingTitle: string; resolution: string; resolutionNotes: string; recipientRole?: EmailRole }): BuiltEmail => ({
    sender: "noreply",
    subject: `Dispute resolved for "${d.bookingTitle}"`,
    content: {
      eyebrow: "Disputes",
      heading: "Dispute resolved",
      paragraphs: [`The dispute on **${d.bookingTitle}** has been decided.`, ...(d.resolutionNotes ? [d.resolutionNotes] : [])],
      facts: [{ label: "Outcome", value: d.resolution }],
      button: { label: "View booking", url: bookingsLink(d.recipientRole) },
    },
  }),

  accountLinked: (provider: "github" | "google"): BuiltEmail => {
    const label = provider === "github" ? "GitHub" : "Google";
    return {
      sender: "accounts",
      subject: `${label} connected to your ${APP_NAME} account`,
      content: {
        eyebrow: "Security",
        heading: `${label} connected`,
        paragraphs: [`**${label}** was connected to your account as a sign-in method.`],
        notice: { tone: "warning", text: "If this wasn't you, contact us right away and change your password." },
        button: { label: "Review account settings", url: appUrl("/settings") },
      },
    };
  },

  artistCallApplication: (d: { applicantName: string; callTitle: string }): BuiltEmail => ({
    sender: "noreply",
    subject: `${d.applicantName} applied to "${d.callTitle}"`,
    content: {
      eyebrow: "Open calls",
      heading: "New applicant on your open call",
      paragraphs: [`**${d.applicantName}** applied to your open call **${d.callTitle}** with their profile attached. A chat is waiting for you in your messages.`],
      button: { label: "Open messages", url: appUrl("/creative/p2p/messages") },
    },
  }),

  // Never includes what the message says: emails are easy to forward and spoof, and
  // keeping the text in the app means it stays encrypted and covered by the safety checks.
  unreadMessages: (d: { fromName: string; count: number; recipientRole: EmailRole }): BuiltEmail => ({
    sender: "noreply",
    subject: `New message from ${plainName(d.fromName)}`,
    content: {
      eyebrow: "Messages",
      heading: d.count > 1 ? `You have ${d.count} unread messages` : "You have an unread message",
      paragraphs: [
        `**${plainName(d.fromName)}** sent you ${d.count > 1 ? `${d.count} messages` : "a message"} on ${APP_NAME}. Read and reply in your messages.`,
        `We never put message text in emails, and we'll never ask you to pay or share your password over email.`,
      ],
      button: { label: "Open messages", url: appUrl(d.recipientRole === "creator" ? "/creative/p2p/messages" : "/venue/messages") },
    },
  }),

  balanceCharged: (d: { otherPartyName: string; eventDate: Date; amount: number; currency: string; recipientRole?: EmailRole }): BuiltEmail => ({
    sender: "noreply",
    subject: "Balance payment received",
    content: {
      eyebrow: "Payments",
      heading: "Balance payment received",
      paragraphs: [`The remaining balance for the booking with **${d.otherPartyName}** was charged. The booking is now paid in full.`],
      facts: [{ label: d.recipientRole === "creator" ? "Your share" : "Charged", value: formatMoney(d.amount, d.currency) }, { label: "Event date", value: formatEmailDate(d.eventDate) }],
      button: { label: "View booking", url: bookingsLink(d.recipientRole) },
    },
  }),

  balanceFailed: (d: { otherPartyName: string; eventDate: Date; recipientRole?: EmailRole }): BuiltEmail => ({
    sender: "noreply",
    subject: "Balance payment failed",
    content: {
      eyebrow: "Payments",
      heading: "Balance payment failed",
      paragraphs: [
        `The balance payment for the booking with **${d.otherPartyName}** on ${formatEmailDate(d.eventDate)} couldn't be charged.`,
        "We'll keep retrying automatically until the event.",
      ],
      notice: { tone: "warning", text: d.recipientRole === "creator" ? "The client has been asked to check their saved card." : "Please check that your saved card is valid and has enough available funds." },
      button: d.recipientRole === "creator" ? { label: "View booking", url: bookingsLink("creator") } : { label: "Check payment methods", url: appUrl("/venue/payment-methods") },
    },
  }),

  milestone: (d: { heading: string; message: string; recipientRole?: EmailRole }): BuiltEmail => ({
    sender: "noreply",
    subject: d.heading,
    content: { eyebrow: "Projects", heading: d.heading, paragraphs: [d.message], button: { label: "View booking", url: bookingsLink(d.recipientRole) } },
  }),

  contactMessage: (d: { name: string; email: string; subject: string; message: string }): BuiltEmail => ({
    sender: "noreply",
    subject: `[Contact form] ${d.subject}`,
    content: {
      eyebrow: "Contact form",
      heading: d.subject,
      paragraphs: d.message.split(/\n{2,}/).map((part) => part.trim()).filter(Boolean),
      facts: [{ label: "From", value: d.name }, { label: "Email", value: d.email }],
      footnote: "Reply to this email to answer directly.",
    },
  }),
};

export const sendProfileReadyEmail = (to: Recipient, role: "musician" | "venue") => deliver(to, emailBuilders.profileReady(role));
export const sendPasswordResetEmail = (to: Recipient, token: string) => deliver(to, emailBuilders.passwordReset(token));
export const sendPasswordSetupEmail = (to: Recipient, token: string) => deliver(to, emailBuilders.passwordSetup(token));
export const sendPasswordAddedEmail = (to: Recipient) => deliver(to, emailBuilders.passwordAdded());
export const sendPasswordChangedEmail = (to: Recipient) => deliver(to, emailBuilders.passwordChanged());
export const sendWelcomeEmail = (to: Recipient, role?: "musician" | "venue") => deliver(to, emailBuilders.welcome(to.name, role));
export const sendAccountDeletionEmail = (to: Recipient) => deliver(to, emailBuilders.accountClosed());
export const sendBookingRequestEmail = (to: Recipient, d: { venueName: string; eventDate: Date; fee: number; currency: string; bookingId: string }) => deliver(to, emailBuilders.bookingRequest(d));
export const sendBookingAcceptedEmail = (to: Recipient, d: Parameters<typeof emailBuilders.bookingAccepted>[0]) => deliver(to, emailBuilders.bookingAccepted(d));
export const sendWorkDeliveredEmail = (to: Recipient, d: Parameters<typeof emailBuilders.workDelivered>[0]) => deliver(to, emailBuilders.workDelivered(d));
export const sendDeliveryApprovedEmail = (to: Recipient, d: Parameters<typeof emailBuilders.deliveryApproved>[0]) => deliver(to, emailBuilders.deliveryApproved(d));
export const sendExtensionRequestEmail = (to: Recipient, d: Parameters<typeof emailBuilders.extensionRequest>[0]) => deliver(to, emailBuilders.extensionRequest(d));
export const sendExtensionDecisionEmail = (to: Recipient, d: Parameters<typeof emailBuilders.extensionDecision>[0]) => deliver(to, emailBuilders.extensionDecision(d));
export const sendStrikeIssuedEmail = (to: Recipient, d: Parameters<typeof emailBuilders.strikeIssued>[0]) => deliver(to, emailBuilders.strikeIssued(d));
export const sendBankPaymentReminderEmail = (to: Recipient, d: Parameters<typeof emailBuilders.bankPaymentReminder>[0]) => deliver(to, emailBuilders.bankPaymentReminder(d));
export const sendBankPaymentExpiredEmail = (to: Recipient, d: Parameters<typeof emailBuilders.bankPaymentExpired>[0]) => deliver(to, emailBuilders.bankPaymentExpired(d));
export const sendBookingDeclinedEmail = (to: Recipient, d: Parameters<typeof emailBuilders.bookingDeclined>[0]) => deliver(to, emailBuilders.bookingDeclined(d));
export const sendBookingCancelledEmail = (to: Recipient, d: Parameters<typeof emailBuilders.bookingCancelled>[0]) => deliver(to, emailBuilders.bookingCancelled(d));
export const sendPaymentFailedEmail = (to: Recipient, d: Parameters<typeof emailBuilders.paymentFailed>[0]) => deliver(to, emailBuilders.paymentFailed(d));
export const sendPayoutReleasedEmail = (to: Recipient, d: Parameters<typeof emailBuilders.payoutReleased>[0]) => deliver(to, emailBuilders.payoutReleased(d));
export const sendJobApplicationReceivedEmail = (to: Recipient, d: Parameters<typeof emailBuilders.jobApplicationReceived>[0]) => deliver(to, emailBuilders.jobApplicationReceived(d));
export const sendJobApplicationStatusEmail = (to: Recipient, d: Parameters<typeof emailBuilders.jobApplicationStatus>[0]) => deliver(to, emailBuilders.jobApplicationStatus(d));
export const sendDisputeFiledEmail = (to: Recipient, d: Parameters<typeof emailBuilders.disputeFiled>[0]) => deliver(to, emailBuilders.disputeFiled(d));
export const sendDisputeResolvedEmail = (to: Recipient, d: Parameters<typeof emailBuilders.disputeResolved>[0]) => deliver(to, emailBuilders.disputeResolved(d));
export const sendAccountLinkedEmail = (to: Recipient, provider: "github" | "google") => deliver(to, emailBuilders.accountLinked(provider));
export const sendArtistCallApplicationEmail = (to: Recipient, d: Parameters<typeof emailBuilders.artistCallApplication>[0]) => deliver(to, emailBuilders.artistCallApplication(d));
export const sendUnreadMessagesEmail = (to: Recipient, d: Parameters<typeof emailBuilders.unreadMessages>[0]) => deliver(to, emailBuilders.unreadMessages(d));
export const sendBalanceChargedEmail = (to: Recipient, d: Parameters<typeof emailBuilders.balanceCharged>[0]) => deliver(to, emailBuilders.balanceCharged(d));
export const sendBalanceFailedEmail = (to: Recipient, d: Parameters<typeof emailBuilders.balanceFailed>[0]) => deliver(to, emailBuilders.balanceFailed(d));
export const sendMilestoneEmail = (to: Recipient, d: Parameters<typeof emailBuilders.milestone>[0]) => deliver(to, emailBuilders.milestone(d));
export const sendContactMessageEmail = (to: Recipient, replyTo: Recipient, d: Parameters<typeof emailBuilders.contactMessage>[0]) => {
  const built = emailBuilders.contactMessage(d);
  return sendEmail({ from: { email: MAIL_FROM.support, name: APP_NAME }, to: [to], replyTo, subject: built.subject, text: renderEmailText(built.content), html: renderEmail(built.content) });
};
