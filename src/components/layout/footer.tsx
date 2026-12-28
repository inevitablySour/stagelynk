import Link from "next/link";
import { LogoMark } from "@/components/brand/logo-mark";
import { APP_NAME } from "@/config";
import { paymentsInTestMode } from "@/components/common/payments-test-notice";

const footerSections = [
  {
    title: "Platform",
    links: [
      { label: "Browse talent", href: "/artists" },
      { label: "Open calls", href: "/jobs" },
      { label: "Join as a creative", href: "/register?role=musician" },
      { label: "Hire a creative", href: "/register?role=venue" },
      { label: "Pricing and FAQ", href: "/pricing" },
    ],
  },
  {
    title: "Company",
    links: [
      { label: "About", href: "/about" },
      { label: "Contact", href: "/contact" },
    ],
  },
  {
    title: "Legal",
    links: [
      { label: "Privacy Policy", href: "/privacy" },
      { label: "Terms of Service", href: "/terms" },
    ],
  },
];

export function Footer() {
  return (
    <footer className="border-t border-line bg-page-muted">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid grid-cols-2 gap-8 md:grid-cols-4">
          {/* Brand column */}
          <div className="col-span-2 md:col-span-1">
            <Link href="/" className="flex items-center gap-2 font-bold text-lg">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-fill text-on-brand">
                <LogoMark className="h-5 w-5" />
              </div>
              <span className="text-brand">
                {APP_NAME}
              </span>
            </Link>
            <p className="mt-3 text-sm text-muted max-w-xs">
              The marketplace connecting creative talent with clients who need them.
            </p>
          </div>

          {footerSections.map((section) => (
            <div key={section.title}>
              <h3 className="text-sm font-semibold text-ink">
                {section.title}
              </h3>
              <ul className="mt-3 space-y-2">
                {section.links.map((link) => (
                  <li key={link.label}>
                    <Link
                      href={link.href}
                      className="text-sm text-muted transition-colors hover:text-ink"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-10 border-t border-line pt-6">
          {paymentsInTestMode() && (
            <p className="mb-2 text-center text-xs text-muted">{APP_NAME} is in beta. Payments are in test mode, so no real money moves yet.</p>
          )}
          <p className="text-center text-xs text-muted">
            &copy; {new Date().getFullYear()} {APP_NAME}. All rights reserved.
          </p>
        </div>
      </div>
    </footer>
  );
}
