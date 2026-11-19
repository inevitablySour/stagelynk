/**
 * Lists uploads that nothing references any more and optionally removes them.
 *
 *   npx tsx scripts/prune-orphaned-uploads.ts           # dry run: only reports
 *   npx tsx scripts/prune-orphaned-uploads.ts --apply   # actually deletes
 *
 * The same logic runs daily through /api/cron/prune-uploads.
 */
import { prisma } from "../src/lib/db";
import { pruneOrphanedUploads } from "../src/lib/prune-uploads";

const apply = process.argv.includes("--apply");

pruneOrphanedUploads({ apply })
  .then((result) => {
    for (const orphan of result.orphans) console.log(`${apply ? "deleting" : "orphan"}: ${orphan.path} (${(orphan.bytes / 1048576).toFixed(2)} MB)`);
    if (result.aborted) console.log(result.aborted);
    console.log(`${apply ? "Deleted" : "Found"} ${apply ? result.deleted : result.orphans.length} orphaned file(s) out of ${result.scanned} scanned.${apply ? "" : " Dry run: pass --apply to delete."}`);
  })
  .catch((error) => { console.error(error); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
