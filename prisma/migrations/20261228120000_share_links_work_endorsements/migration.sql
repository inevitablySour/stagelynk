-- Short share links for creative profiles (/a/<handle>) and open calls (/c/<code>),
-- the "shared your profile" checklist step, budget ranges on creatives' open calls,
-- and endorsements asked for one portfolio work.

-- AlterTable
ALTER TABLE "MusicianProfile" ADD COLUMN     "profileSharedAt" TIMESTAMP(3),
ADD COLUMN     "shareHandle" TEXT;

-- AlterTable
ALTER TABLE "JobListing" ADD COLUMN     "shareCode" TEXT;

-- Existing open calls get a code now; new ones get one when they're posted.
UPDATE "JobListing" SET "shareCode" = substr(md5(random()::text || "id"), 1, 8) WHERE "shareCode" IS NULL;

-- AlterTable
ALTER TABLE "ArtistOpenCall" ADD COLUMN     "budgetMax" DOUBLE PRECISION,
ADD COLUMN     "budgetMin" DOUBLE PRECISION,
ADD COLUMN     "hideBudget" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "EndorsementInvite" ADD COLUMN     "workId" TEXT;

-- AlterTable
ALTER TABLE "Endorsement" ADD COLUMN     "workId" TEXT,
ADD COLUMN     "workTitle" TEXT NOT NULL DEFAULT '';

-- One endorsement per member per creative becomes one per member per creative per work.
DROP INDEX "Endorsement_musicianId_endorserUserId_key";

-- CreateIndex
CREATE UNIQUE INDEX "Endorsement_musicianId_endorserUserId_workId_key" ON "Endorsement"("musicianId", "endorserUserId", "workId");

-- CreateIndex
CREATE INDEX "Endorsement_workId_idx" ON "Endorsement"("workId");

-- CreateIndex
CREATE INDEX "EndorsementInvite_workId_idx" ON "EndorsementInvite"("workId");

-- CreateIndex
CREATE UNIQUE INDEX "JobListing_shareCode_key" ON "JobListing"("shareCode");

-- CreateIndex
CREATE UNIQUE INDEX "MusicianProfile_shareHandle_key" ON "MusicianProfile"("shareHandle");

-- AddForeignKey
ALTER TABLE "EndorsementInvite" ADD CONSTRAINT "EndorsementInvite_workId_fkey" FOREIGN KEY ("workId") REFERENCES "PortfolioWork"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Endorsement" ADD CONSTRAINT "Endorsement_workId_fkey" FOREIGN KEY ("workId") REFERENCES "PortfolioWork"("id") ON DELETE SET NULL ON UPDATE CASCADE;
