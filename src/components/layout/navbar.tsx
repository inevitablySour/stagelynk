"use client";

import Link from "next/link";
import { useState } from "react";
import { signOut, useSession } from "next-auth/react";
import { LayoutDashboard, LogIn, LogOut, Menu, Settings, UserPlus, X } from "lucide-react";
import { LogoMark } from "@/components/brand/logo-mark";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { APP_NAME, NAV_LINKS } from "@/config";
import { homeForRole } from "@/lib/role-home";
const getDashboardHref = homeForRole;

/** The site's top bar. `fullWidth` spans the window, for dashboards with a sidebar below it. */
export function Navbar({ fullWidth = false }: { fullWidth?: boolean } = {}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { data: session, status } = useSession();
  const user = session?.user;
  const isAuthenticated = status === "authenticated" && Boolean(user);
  const dashboardHref = getDashboardHref(user?.role);
  const displayName = user?.name ?? user?.email ?? "Account";

  function handleSignOut() {
    void signOut({ callbackUrl: "/" });
  }

  return (
    <header className="sticky top-0 z-50 w-full border-b border-line bg-surface/90 shadow-sm backdrop-blur-lg">
      <div className={`mx-auto flex h-16 items-center justify-between px-4 sm:px-6 lg:px-8 ${fullWidth ? "" : "max-w-7xl"}`}>
        {/* Logo */}
        <Link href="/" className="flex items-center gap-2 font-bold text-xl">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-fill text-on-brand">
            <LogoMark className="h-6 w-6" />
          </div>
          <span className="text-brand">
            {APP_NAME}
          </span>
        </Link>

        {/* Desktop nav */}
        <nav className="hidden items-center gap-8 lg:flex">
          {NAV_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="text-sm font-medium text-muted transition-colors hover:text-ink"
            >
              {link.label}
            </Link>
          ))}
        </nav>

        {/* Desktop actions */}
        <div className="hidden items-center gap-3 lg:flex">
          <ThemeToggle />
          {status === "loading" ? (
            <div className="h-9 w-36 animate-pulse rounded-md bg-surface-strong" aria-hidden="true" />
          ) : isAuthenticated ? (
            <>
              <Button variant="ghost" size="sm" asChild>
                <Link href={dashboardHref}>
                  <LayoutDashboard className="mr-1 h-4 w-4" />
                  Dashboard
                </Link>
              </Button>
              <Button variant="outline" size="sm" asChild>
                <Link href="/settings">
                  <Settings className="mr-1 h-4 w-4" />
                  <span className="max-w-32 truncate">{displayName}</span>
                </Link>
              </Button>
              <Button variant="ghost" size="sm" type="button" onClick={handleSignOut}>
                <LogOut className="mr-1 h-4 w-4" />
                Sign out
              </Button>
            </>
          ) : (
            <>
              <Button variant="ghost" size="sm" asChild>
                <Link href="/login">
                  <LogIn className="mr-1 h-4 w-4" />
                  Log in
                </Link>
              </Button>
              <Button size="sm" asChild>
                <Link href="/register">
                  <UserPlus className="mr-1 h-4 w-4" />
                  Sign up
                </Link>
              </Button>
            </>
          )}
        </div>

        {/* Mobile menu toggle */}
        <button
          className={`-mr-2 h-11 w-11 items-center justify-center rounded-lg text-muted lg:hidden ${fullWidth ? "hidden" : "flex"}`}
          onClick={() => setMobileOpen(!mobileOpen)}
          aria-label="Toggle menu"
          aria-expanded={mobileOpen}
          aria-controls="public-mobile-navigation"
        >
          {mobileOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
        </button>
      </div>

      {/* Mobile dropdown */}
      {mobileOpen && (
        <div id="public-mobile-navigation" className="border-t lg:hidden border-line bg-sand-50 px-4 pb-4">
          <nav className="flex flex-col gap-3 pt-4">
            {NAV_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="text-sm font-medium text-muted hover:text-ink"
                onClick={() => setMobileOpen(false)}
              >
                {link.label}
              </Link>
            ))}
            <hr className="border-line" />
            <div className="flex items-center justify-between text-sm font-medium text-muted">Theme<ThemeToggle /></div>
            {status === "loading" ? (
              <div className="h-9 animate-pulse rounded-md bg-surface-strong" aria-hidden="true" />
            ) : isAuthenticated ? (
              <>
                <Link
                  href={dashboardHref}
                  className="text-sm font-medium text-muted"
                  onClick={() => setMobileOpen(false)}
                >
                  Dashboard
                </Link>
                <Link
                  href="/settings"
                  className="text-sm font-medium text-muted"
                  onClick={() => setMobileOpen(false)}
                >
                  Account settings
                </Link>
                <button
                  type="button"
                  className="text-left text-sm font-medium text-muted"
                  onClick={() => {
                    setMobileOpen(false);
                    handleSignOut();
                  }}
                >
                  Sign out
                </button>
              </>
            ) : (
              <>
                <Link href="/login" className="text-sm font-medium text-muted" onClick={() => setMobileOpen(false)}>
                  Log in
                </Link>
                <Button size="sm" asChild>
                  <Link href="/register" onClick={() => setMobileOpen(false)}>Sign up free</Link>
                </Button>
              </>
            )}
          </nav>
        </div>
      )}
    </header>
  );
}
