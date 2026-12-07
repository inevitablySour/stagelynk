-- CreateEnum
CREATE TYPE "EndorsementAudience" AS ENUM ('members', 'anyone');

-- CreateEnum
CREATE TYPE "EndorsementStatus" AS ENUM ('pending', 'approved', 'hidden');

-- AlterTable
ALTER TABLE "Album" ADD COLUMN     "genreSlugs" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "Track" ADD COLUMN     "genreSlugs" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "PortfolioWork" (
    "id" TEXT NOT NULL,
    "musicianId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "title" TEXT NOT NULL DEFAULT '',
    "description" TEXT NOT NULL DEFAULT '',
    "year" INTEGER,
    "role" TEXT NOT NULL DEFAULT '',
    "featured" BOOLEAN NOT NULL DEFAULT false,
    "position" INTEGER NOT NULL DEFAULT 0,
    "genreSlugs" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "formatSlugs" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PortfolioWork_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EndorsementInvite" (
    "id" TEXT NOT NULL,
    "musicianId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "audience" "EndorsementAudience" NOT NULL DEFAULT 'members',
    "label" TEXT NOT NULL DEFAULT '',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EndorsementInvite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Endorsement" (
    "id" TEXT NOT NULL,
    "musicianId" TEXT NOT NULL,
    "inviteId" TEXT,
    "endorserUserId" TEXT,
    "endorserName" TEXT NOT NULL,
    "endorserEmail" TEXT,
    "endorserRole" TEXT NOT NULL DEFAULT '',
    "relationship" TEXT NOT NULL DEFAULT '',
    "message" TEXT NOT NULL,
    "workedTogether" BOOLEAN NOT NULL DEFAULT false,
    "status" "EndorsementStatus" NOT NULL DEFAULT 'pending',
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Endorsement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PortfolioWork_musicianId_position_idx" ON "PortfolioWork"("musicianId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "EndorsementInvite_token_key" ON "EndorsementInvite"("token");

-- CreateIndex
CREATE INDEX "EndorsementInvite_musicianId_idx" ON "EndorsementInvite"("musicianId");

-- CreateIndex
CREATE INDEX "Endorsement_musicianId_status_idx" ON "Endorsement"("musicianId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Endorsement_musicianId_endorserUserId_key" ON "Endorsement"("musicianId", "endorserUserId");

-- AddForeignKey
ALTER TABLE "PortfolioWork" ADD CONSTRAINT "PortfolioWork_musicianId_fkey" FOREIGN KEY ("musicianId") REFERENCES "MusicianProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EndorsementInvite" ADD CONSTRAINT "EndorsementInvite_musicianId_fkey" FOREIGN KEY ("musicianId") REFERENCES "MusicianProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Endorsement" ADD CONSTRAINT "Endorsement_musicianId_fkey" FOREIGN KEY ("musicianId") REFERENCES "MusicianProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Endorsement" ADD CONSTRAINT "Endorsement_inviteId_fkey" FOREIGN KEY ("inviteId") REFERENCES "EndorsementInvite"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Move each artist's existing media links into the new works table, keeping their order.
INSERT INTO "PortfolioWork" ("id", "musicianId", "url", "title", "position", "updatedAt")
SELECT 'pw' || replace(gen_random_uuid()::text, '-', ''), m."id", item->>'url', COALESCE(item->>'title', ''), (ord - 1)::int, CURRENT_TIMESTAMP
FROM "MusicianProfile" m, jsonb_array_elements(m."featuredMedia"::jsonb) WITH ORDINALITY AS t(item, ord)
WHERE jsonb_typeof(m."featuredMedia"::jsonb) = 'array' AND COALESCE(item->>'url', '') <> '';
