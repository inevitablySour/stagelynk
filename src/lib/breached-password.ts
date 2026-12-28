import { createHash } from "node:crypto";
import { getLogger } from "@/lib/logger";

const log = getLogger("breached-password");

export const BREACHED_PASSWORD_MESSAGE =
  "This password has appeared in a data breach, so it's easy to guess. Please choose a different one.";

type Fetch = typeof fetch;

/**
 * How many times a password appears in Have I Been Pwned's breach corpus, or
 * null when the check couldn't run. Uses the k-anonymity range API: only the
 * first five characters of the password's SHA-1 leave the server, and the
 * response is padded so its size gives nothing away either.
 */
export async function breachCount(password: string, fetchImpl: Fetch = fetch): Promise<number | null> {
  const hash = createHash("sha1").update(password, "utf8").digest("hex").toUpperCase();
  const prefix = hash.slice(0, 5);
  const suffix = hash.slice(5);
  try {
    const response = await fetchImpl(`https://api.pwnedpasswords.com/range/${prefix}`, {
      headers: { "Add-Padding": "true", "User-Agent": "StageLynk-password-check" },
      signal: AbortSignal.timeout(3000),
      cache: "no-store",
    });
    if (!response.ok) {
      log.warn({ status: response.status }, "Breached-password check unavailable");
      return null;
    }
    for (const line of (await response.text()).split("\n")) {
      const [candidate, count] = line.trim().split(":");
      if (candidate === suffix) return Number.parseInt(count, 10) || 0;
    }
    return 0;
  } catch {
    log.warn("Breached-password check failed");
    return null;
  }
}

/** True only when the password is known to be breached. If the service is down, sign-up carries on. */
export async function isBreachedPassword(password: string, fetchImpl: Fetch = fetch): Promise<boolean> {
  const count = await breachCount(password, fetchImpl);
  return count !== null && count > 0;
}
