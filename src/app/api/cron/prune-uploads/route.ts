import { NextResponse } from "next/server";
import { getLogger } from "@/lib/logger";
import { pruneOrphanedUploads } from "@/lib/prune-uploads";

const log = getLogger("cron-prune-uploads");

/**
 * Deletes uploaded photos and audio clips that nothing references and that are
 * more than 24 hours old (an upload that was abandoned before saving). Runs
 * daily from .github/workflows/prune-uploads.yml.
 */
export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || request.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  }
  try {
    const result = await pruneOrphanedUploads({ apply: true });
    if (result.aborted) {
      log.error({ orphans: result.orphans.length, scanned: result.scanned }, result.aborted);
      return NextResponse.json({ success: false, message: result.aborted }, { status: 500 });
    }
    const bytes = result.orphans.reduce((sum, o) => sum + o.bytes, 0);
    log.info({ scanned: result.scanned, deleted: result.deleted, bytes }, "Pruned orphaned uploads");
    return NextResponse.json({ success: true, data: { scanned: result.scanned, deleted: result.deleted, bytes } });
  } catch (error) {
    log.error({ err: error }, "Pruning orphaned uploads failed");
    return NextResponse.json({ success: false, message: "Pruning failed" }, { status: 500 });
  }
}
