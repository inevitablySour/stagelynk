-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "refundRatio" DOUBLE PRECISION,
ADD COLUMN     "refundedAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "cancellationSettledAt" TIMESTAMP(3),
ADD COLUMN     "payoutHoldDays" INTEGER,
ADD COLUMN     "payoutReserveAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "payoutReserveReleaseAt" TIMESTAMP(3),
ADD COLUMN     "payoutReserveReleasedAt" TIMESTAMP(3),
ADD COLUMN     "chargebackAt" TIMESTAMP(3),
ADD COLUMN     "payoutsFrozenAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "MarketplaceTransaction" ADD COLUMN     "refundedAmount" DOUBLE PRECISION NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Payout" ADD COLUMN     "reversedAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "reversedAt" TIMESTAMP(3);
