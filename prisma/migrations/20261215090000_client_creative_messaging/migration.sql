-- Client↔creative messaging: conversation members and message senders become
-- accounts (User) instead of creative profiles, so a client can take part, and a
-- conversation can belong to one booking. Existing rows are carried over to the
-- account that owns each creative profile; nothing is deleted.

-- AlterEnum
ALTER TYPE "ConversationKind" ADD VALUE 'booking';

-- Conversation → booking (one thread per booking)
ALTER TABLE "Conversation" ADD COLUMN "bookingId" TEXT;
CREATE UNIQUE INDEX "Conversation_bookingId_key" ON "Conversation"("bookingId");
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Participants: musicianId → userId, carried over
ALTER TABLE "ConversationParticipant" DROP CONSTRAINT "ConversationParticipant_musicianId_fkey";
DROP INDEX "ConversationParticipant_conversationId_musicianId_key";
DROP INDEX "ConversationParticipant_musicianId_idx";
ALTER TABLE "ConversationParticipant" ADD COLUMN "userId" TEXT, ADD COLUMN "lastEmailedAt" TIMESTAMP(3);
UPDATE "ConversationParticipant" cp SET "userId" = mp."userId" FROM "MusicianProfile" mp WHERE mp."id" = cp."musicianId";
ALTER TABLE "ConversationParticipant" ALTER COLUMN "userId" SET NOT NULL;
ALTER TABLE "ConversationParticipant" DROP COLUMN "musicianId";
CREATE INDEX "ConversationParticipant_userId_idx" ON "ConversationParticipant"("userId");
CREATE UNIQUE INDEX "ConversationParticipant_conversationId_userId_key" ON "ConversationParticipant"("conversationId", "userId");
ALTER TABLE "ConversationParticipant" ADD CONSTRAINT "ConversationParticipant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Messages: senderId now holds the sending account's id, carried over
ALTER TABLE "Message" DROP CONSTRAINT "Message_senderId_fkey";
UPDATE "Message" m SET "senderId" = mp."userId" FROM "MusicianProfile" mp WHERE mp."id" = m."senderId";
ALTER TABLE "Message" ADD CONSTRAINT "Message_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
