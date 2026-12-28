/**
 * Client-safe. A post-login destination taken from a URL parameter, accepted only
 * when it is a path on this site. Anything else (another site, "//host",
 * "/\\host", control characters) gives null so the caller uses its default.
 */
export function safeCallbackPath(value: string | null | undefined): string | null {
  if (!value || value.length > 500) return null;
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return null;
  if (/[\u0000-\u001f\u007f\\]/.test(value)) return null;
  try {
    const base = "https://callback.invalid";
    const url = new URL(value, base);
    if (url.origin !== base) return null;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return null;
  }
}

/** The safe callbackUrl from the current page's address, in the browser. */
export function callbackFromLocation(): string | null {
  if (typeof window === "undefined") return null;
  return safeCallbackPath(new URLSearchParams(window.location.search).get("callbackUrl"));
}
