-- CreateEnum
CREATE TYPE "ExtensionStatus" AS ENUM ('pending', 'accepted', 'declined');

-- AlterEnum
ALTER TYPE "MilestoneStatus" ADD VALUE 'funded';

-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "creatorRespondedAt" TIMESTAMP(3),
ADD COLUMN     "lateDays" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "lateFeePercent" DOUBLE PRECISION NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "BookingMilestone" ADD COLUMN     "dueDate" TIMESTAMP(3),
ADD COLUMN     "fundedAt" TIMESTAMP(3),
ADD COLUMN     "fundingDueAt" TIMESTAMP(3),
ADD COLUMN     "lateDays" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "lateFeePercent" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "payoutHoldDays" INTEGER,
ADD COLUMN     "payoutReleaseAt" TIMESTAMP(3),
ADD COLUMN     "payoutStatus" "PayoutStatus" NOT NULL DEFAULT 'pending';

-- AlterTable
ALTER TABLE "MusicianProfile" ADD COLUMN     "strikePausedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "ProjectApplication" ADD COLUMN     "proposedDeliveryDate" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "BookingExtension" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "milestoneId" TEXT,
    "round" INTEGER NOT NULL,
    "newDate" TIMESTAMP(3) NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "ExtensionStatus" NOT NULL DEFAULT 'pending',
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BookingExtension_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LateFeeWaiver" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "milestoneId" TEXT,
    "stage" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LateFeeWaiver_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CreatorStrike" (
    "id" TEXT NOT NULL,
    "musicianId" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "milestoneId" TEXT,
    "reason" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "removedAt" TIMESTAMP(3),
    "removedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CreatorStrike_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BookingExtension_bookingId_idx" ON "BookingExtension"("bookingId");

-- CreateIndex
CREATE INDEX "BookingExtension_milestoneId_idx" ON "BookingExtension"("milestoneId");

-- CreateIndex
CREATE INDEX "LateFeeWaiver_bookingId_idx" ON "LateFeeWaiver"("bookingId");

-- CreateIndex
CREATE UNIQUE INDEX "LateFeeWaiver_bookingId_milestoneId_stage_key" ON "LateFeeWaiver"("bookingId", "milestoneId", "stage");

-- CreateIndex
CREATE INDEX "CreatorStrike_musicianId_idx" ON "CreatorStrike"("musicianId");

-- CreateIndex
CREATE INDEX "CreatorStrike_bookingId_idx" ON "CreatorStrike"("bookingId");

-- AddForeignKey
ALTER TABLE "BookingExtension" ADD CONSTRAINT "BookingExtension_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingExtension" ADD CONSTRAINT "BookingExtension_milestoneId_fkey" FOREIGN KEY ("milestoneId") REFERENCES "BookingMilestone"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LateFeeWaiver" ADD CONSTRAINT "LateFeeWaiver_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LateFeeWaiver" ADD CONSTRAINT "LateFeeWaiver_milestoneId_fkey" FOREIGN KEY ("milestoneId") REFERENCES "BookingMilestone"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreatorStrike" ADD CONSTRAINT "CreatorStrike_musicianId_fkey" FOREIGN KEY ("musicianId") REFERENCES "MusicianProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreatorStrike" ADD CONSTRAINT "CreatorStrike_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

