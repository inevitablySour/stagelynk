/**
 * Encrypts message bodies that were stored before message encryption was switched on.
 * Run once after the client_creative_messaging migration, with MESSAGE_ENCRYPTION_KEY set:
 *   npx tsx scripts/encrypt-existing-messages.ts
 *
 * Safe to run again: rows that are already encrypted are skipped. It prints counts
 * only, never message text.
 */
import { prisma } from "../src/lib/db";
import { encryptMessage, isEncrypted } from "../src/lib/message-crypto";

async function main() {
  let cursor: string | undefined;
  let encrypted = 0;
  let skipped = 0;
  for (;;) {
    const batch = await prisma.message.findMany({
      select: { id: true, conversationId: true, body: true },
      orderBy: { id: "asc" },
      take: 200,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
    });
    if (batch.length === 0) break;
    for (const m of batch) {
      if (isEncrypted(m.body)) { skipped += 1; continue; }
      // Only overwrite the row if it still holds the same plain text we read.
      const res = await prisma.message.updateMany({ where: { id: m.id, body: m.body }, data: { body: encryptMessage(m.body, m.conversationId) } });
      encrypted += res.count;
    }
    cursor = batch[batch.length - 1].id;
  }
  console.log(`Encrypted ${encrypted} messages; ${skipped} were already encrypted.`);
}

main()
  .catch((err) => { console.error(err instanceof Error ? err.message : "Failed"); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
