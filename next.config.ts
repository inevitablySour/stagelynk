import type { NextConfig } from "next";

/**
 * Security headers on every response:
 * - HSTS: browsers only ever talk to the site over HTTPS, so traffic (messages
 *   included) can't be downgraded to plain HTTP. Ignored on http://localhost.
 * - No framing: the site can't be embedded by another site to trick clicks.
 * - nosniff: files are only treated as the type we send.
 * - Referrer: other sites see only our origin, never a page URL with ids in it.
 * - Permissions: camera, microphone and location are off unless we add a feature that needs them.
 */
const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  serverExternalPackages: ["argon2", "pino", "pino-pretty"],
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  // The creative dashboard moved from /musician to /creative. Links in emails
  // already sent, bookmarks and Stripe onboarding started before the move still land.
  async redirects() {
    return [
      { source: "/musician", destination: "/creative", permanent: true },
      { source: "/musician/:path*", destination: "/creative/:path*", permanent: true },
    ];
  },
};

export default nextConfig;
