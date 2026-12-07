-- Project bookings: start and delivery tracking.
ALTER TABLE "Booking" ADD COLUMN "workStartedAt" TIMESTAMP(3);
ALTER TABLE "Booking" ADD COLUMN "deliveredAt" TIMESTAMP(3);
ALTER TABLE "Booking" ADD COLUMN "deliveryNote" TEXT;
ALTER TABLE "Booking" ADD COLUMN "deliveryApprovedAt" TIMESTAMP(3);
