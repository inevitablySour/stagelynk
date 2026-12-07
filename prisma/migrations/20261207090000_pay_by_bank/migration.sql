-- Pay by bank (iDEAL / Bancontact): the client pays after the creator accepts.
ALTER TABLE "Booking" ADD COLUMN "paymentMethodKind" TEXT NOT NULL DEFAULT 'card';
ALTER TABLE "Booking" ADD COLUMN "paymentDueAt" TIMESTAMP(3);
ALTER TABLE "Booking" ADD COLUMN "paymentReminderSentAt" TIMESTAMP(3);
CREATE INDEX "Booking_paymentMethodKind_paymentDueAt_idx" ON "Booking"("paymentMethodKind", "paymentDueAt");
