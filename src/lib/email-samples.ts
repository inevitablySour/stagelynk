import { emailBuilders } from "@/lib/email-templates";

/** Sample values for every email, used by the preview script and the tests. */
export const sampleDate = new Date("2026-12-19T00:00:00Z");
export const emailSamples = {
  profileReady: emailBuilders.profileReady("musician"),
  passwordReset: emailBuilders.passwordReset("tok_123"),
  passwordSetup: emailBuilders.passwordSetup("tok_123"),
  passwordAdded: emailBuilders.passwordAdded(),
  passwordChanged: emailBuilders.passwordChanged(),
  welcome: emailBuilders.welcome("Sam", "venue"),
  accountClosed: emailBuilders.accountClosed(),
  bookingRequest: emailBuilders.bookingRequest({ venueName: "The Hall", eventDate: sampleDate, fee: 300, currency: "EUR" }),
  bookingAccepted: emailBuilders.bookingAccepted({ artistName: "Nova", eventDate: sampleDate, totalChargeAmount: 108.55, currency: "EUR", balanceDueAt: sampleDate }),
  bookingAcceptedPayByBank: emailBuilders.bookingAccepted({ artistName: "Nova", eventDate: sampleDate, totalChargeAmount: 108.35, currency: "EUR", payBy: sampleDate }),
  workDelivered: emailBuilders.workDelivered({ artistName: "Nova", projectTitle: "Album mix", note: "Files are in the shared folder.", approveBy: sampleDate }),
  deliveryApproved: emailBuilders.deliveryApproved({ projectTitle: "Album mix", auto: false, payoutAt: sampleDate }),
  deliveryAutoApproved: emailBuilders.deliveryApproved({ projectTitle: "Album mix", auto: true, payoutAt: sampleDate }),
  bankPaymentReminder: emailBuilders.bankPaymentReminder({ artistName: "Nova", eventDate: sampleDate, totalChargeAmount: 108.35, currency: "EUR", payBy: sampleDate }),
  bankPaymentExpiredClient: emailBuilders.bankPaymentExpired({ artistName: "Nova", eventDate: sampleDate, recipientRole: "client" }),
  bankPaymentExpiredCreator: emailBuilders.bankPaymentExpired({ artistName: "Nova", eventDate: sampleDate, recipientRole: "creator" }),
  bookingDeclined: emailBuilders.bookingDeclined({ artistName: "Nova", eventDate: sampleDate }),
  cancelledClient: emailBuilders.bookingCancelled({ otherPartyName: "Nova", eventDate: sampleDate, refundAmount: 52.5, recipientRole: "client" }),
  cancelledCreator: emailBuilders.bookingCancelled({ otherPartyName: "The Hall", eventDate: sampleDate, creatorEarns: 50, creatorPayoutAt: sampleDate, recipientRole: "creator" }),
  paymentFailed: emailBuilders.paymentFailed({ artistName: "Nova", eventDate: sampleDate }),
  payoutReleased: emailBuilders.payoutReleased({ venueName: "The Hall", amount: 100, currency: "EUR" }),
  jobApplicationReceived: emailBuilders.jobApplicationReceived({ artistName: "Nova", jobTitle: "Wedding DJ" }),
  jobAccepted: emailBuilders.jobApplicationStatus({ jobTitle: "Wedding DJ", venueName: "The Hall", status: "accepted" }),
  jobDeclined: emailBuilders.jobApplicationStatus({ jobTitle: "Wedding DJ", venueName: "The Hall", status: "declined" }),
  disputeFiled: emailBuilders.disputeFiled({ otherPartyName: "The Hall", bookingTitle: "Gig", reason: "Late arrival", responseDeadline: sampleDate, recipientRole: "creator" }),
  disputeResolved: emailBuilders.disputeResolved({ bookingTitle: "Gig", resolution: "Partial refund issued", resolutionNotes: "Agreed 50%", recipientRole: "client" }),
  accountLinked: emailBuilders.accountLinked("google"),
  artistCall: emailBuilders.artistCallApplication({ applicantName: "Nova", callTitle: "Need a mixer" }),
  balanceCharged: emailBuilders.balanceCharged({ otherPartyName: "Nova", eventDate: sampleDate, amount: 140, currency: "EUR", recipientRole: "client" }),
  balanceFailed: emailBuilders.balanceFailed({ otherPartyName: "Nova", eventDate: sampleDate, recipientRole: "client" }),
  milestone: emailBuilders.milestone({ heading: "Milestone paid", message: "Mix 1 was approved.", recipientRole: "creator" }),
  contact: emailBuilders.contactMessage({ name: "Sam", email: "sam@example.com", subject: "Help", message: "Hello\n\nSecond paragraph" }),
};

