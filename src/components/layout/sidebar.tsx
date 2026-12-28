"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { NAV_LINKS } from "@/config";
import {
  LayoutDashboard, User, Music, Calendar, Star, Settings, Search, Crown,
  Briefcase, FileText, Megaphone, Menu, X, Wallet, MessageCircle, Users, Award,
  FolderOpen, Send, CreditCard, Receipt, LifeBuoy, PanelLeftClose, PanelLeftOpen, LogOut,
} from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";
import { homeForRole } from "@/lib/role-home";
import type { UserRole } from "@/types";

const iconMap: Record<string, React.ElementType> = {
  LayoutDashboard, User, Music, Calendar, Star, Settings, Search, Crown,
  Briefcase, FileText, Megaphone, Wallet, MessageCircle, Users, Award,
  FolderOpen, Send, CreditCard, Receipt,
};

// Whether the desktop sidebar is collapsed to icons, remembered in this browser.
const COLLAPSE_KEY = "sidebar-collapsed";
const COLLAPSE_EVENT = "sidebar-collapsed-change";
function subscribeCollapsed(onChange: () => void) {
  window.addEventListener(COLLAPSE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(COLLAPSE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}
const readCollapsed = () => {
  try { return localStorage.getItem(COLLAPSE_KEY) === "1"; } catch { return false; }
};
function setCollapsed(value: boolean) {
  try { localStorage.setItem(COLLAPSE_KEY, value ? "1" : "0"); } catch { /* private mode: just this page */ }
  window.dispatchEvent(new Event(COLLAPSE_EVENT));
}

interface SidebarProps {
  role: UserRole;
  navItems: readonly { label: string; href: string; icon: string; group?: string }[];
}

export function Sidebar({ role, navItems }: SidebarProps) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const collapsed = useSyncExternalStore(subscribeCollapsed, readCollapsed, () => false);
  useEffect(() => {
    if (!open) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open]);

  // Unread messages for the Messages item; refreshed when the page changes.
  const hasMessages = navItems.some((item) => item.icon === "MessageCircle");
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    if (!hasMessages) return;
    let cancelled = false;
    fetch("/api/conversations/unread", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => { if (!cancelled && json?.success) setUnread(json.data.unread); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [hasMessages, pathname]);


  const home = homeForRole(role);
  const isActive = (href: string) => pathname === href || (href !== home && pathname.startsWith(href + "/"));
  const current = pathname.startsWith("/settings") ? "Settings" : navItems.find((item) => isActive(item.href))?.label;

  // Consecutive items with the same group share a heading.
  const sections: { group?: string; items: (typeof navItems)[number][] }[] = [];
  for (const item of navItems) {
    const last = sections[sections.length - 1];
    if (last && last.group === item.group) last.items.push(item);
    else sections.push({ group: item.group, items: [item] });
  }

  const linkClass = (active: boolean) =>
    cn(
      "relative flex items-center gap-3 rounded-xl border border-transparent px-3 py-2 text-sm font-medium transition-colors lg:py-1.5 pointer-coarse:py-2.5",
      collapsed && "lg:justify-center lg:px-0",
      active ? "border-brand/15 bg-brand-soft text-brand" : "text-muted hover:bg-surface-strong hover:text-ink"
    );
  // Collapsed on desktop: labels stay for screen readers, and show as tooltips.
  const labelClass = collapsed ? "lg:sr-only" : undefined;

  return (
    <>
      {/* Small screens: a bar under the site bar that names the page and opens the dashboard menu. */}
      <div className="fixed inset-x-0 top-16 z-40 flex h-12 items-center justify-between gap-3 border-b border-line bg-surface/95 px-4 backdrop-blur-lg lg:hidden">
        <Link href={home} className="min-w-0 truncate text-sm font-semibold text-ink">
          <span className="font-normal text-muted">Dashboard</span>{current ? <> <span aria-hidden className="text-muted">/</span> {current}</> : null}
        </Link>
        <button
          type="button"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-sm font-medium text-ink pointer-coarse:py-2.5"
          onClick={() => setOpen(!open)}
          aria-label={open ? "Close dashboard menu" : "Open dashboard menu"}
          aria-expanded={open}
          aria-controls="dashboard-navigation"
        >
          {open ? <X className="h-4 w-4" aria-hidden /> : <Menu className="h-4 w-4" aria-hidden />} Menu
        </button>
      </div>

      {/* Overlay */}
      {open && (
        <button type="button" aria-label="Close dashboard navigation" className="fixed inset-x-0 bottom-0 top-28 z-30 bg-wine-900/40 backdrop-blur-sm lg:hidden" onClick={() => setOpen(false)} />
      )}

      {/* Sidebar panel */}
      <aside
        id="dashboard-navigation"
        className={cn(
          "fixed bottom-0 left-0 top-28 z-40 flex w-64 shrink-0 flex-col overflow-y-auto border-r border-line bg-surface transition-[transform,width] duration-200 lg:sticky lg:top-16 lg:visible lg:h-[calc(100dvh-4rem)] lg:translate-x-0 lg:overflow-visible",
          collapsed && "lg:w-[4.5rem]",
          open ? "visible translate-x-0" : "invisible -translate-x-full"
        )}
      >

        {/* Desktop: collapse to icons, top-left. Sign out and the theme switch are in the site bar above. */}
        <div className={cn("hidden px-3 pt-3 lg:flex", collapsed && "lg:justify-center")}>
          <button
            type="button"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-strong hover:text-ink pointer-coarse:h-11 pointer-coarse:w-11"
            onClick={() => setCollapsed(!collapsed)}
            aria-expanded={!collapsed}
            aria-controls="dashboard-navigation"
            aria-label={collapsed ? "Expand menu" : "Collapse menu"}
            title={collapsed ? "Expand menu" : "Collapse menu"}
          >
            {collapsed ? <PanelLeftOpen className="h-4 w-4" aria-hidden /> : <PanelLeftClose className="h-4 w-4" aria-hidden />}
          </button>
        </div>

        {/* Nav items */}
        <nav aria-label="Dashboard" className="px-3 py-4 [scrollbar-width:thin] lg:flex-1 lg:overflow-y-auto lg:pt-2">
          <div className="space-y-3">
            {sections.map((section, index) => (
              <div key={section.group ?? `top-${index}`}>
                {section.group && <p className={cn("mb-1 px-3 text-xs font-medium text-muted", collapsed && "lg:sr-only")}>{section.group}</p>}
                {section.group && collapsed && <hr aria-hidden className="mx-2 mb-2 hidden border-line lg:block" />}
                <ul className="space-y-0.5">
                  {section.items.map((item) => {
                    const Icon = iconMap[item.icon] ?? LayoutDashboard;
                    const active = isActive(item.href);
                    return (
                      <li key={item.href}>
                        <Link href={item.href} aria-current={active ? "page" : undefined} onClick={() => setOpen(false)} className={linkClass(active)} title={collapsed ? item.label : undefined}>
                          <Icon className="h-4 w-4 shrink-0" aria-hidden />
                          <span className={labelClass}>{item.label}</span>
                          {item.icon === "MessageCircle" && unread > 0 && (
                            <span className={cn("ml-auto rounded-full bg-brand-fill px-2 py-0.5 text-xs font-semibold tabular-nums text-on-brand", collapsed && "lg:absolute lg:right-1 lg:top-0.5 lg:ml-0 lg:px-1.5 lg:text-[0.625rem]")}>
                              {unread > 99 ? "99+" : unread}<span className="sr-only"> unread</span>
                            </span>
                          )}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </nav>

        {/* Bottom */}
        <ul className="space-y-0.5 border-t border-line px-3 py-2">
          <li>
            <Link href="/settings" aria-current={current === "Settings" ? "page" : undefined} onClick={() => setOpen(false)} className={linkClass(current === "Settings")} title={collapsed ? "Settings" : undefined}>
              <Settings className="h-4 w-4 shrink-0" aria-hidden />
              <span className={labelClass}>Settings</span>
            </Link>
          </li>
          <li>
            <Link href="/contact" onClick={() => setOpen(false)} className={linkClass(false)} title={collapsed ? "Help and support" : undefined}>
              <LifeBuoy className="h-4 w-4 shrink-0" aria-hidden />
              <span className={labelClass}>Help and support</span>
            </Link>
          </li>
        </ul>
        {/* Small screens: the site's links live here too, so there's one menu, not two. */}
        <div className="border-t border-line px-3 py-2 lg:hidden">
          <p className="mb-1 mt-1 px-3 text-xs font-medium text-muted">Explore</p>
          <ul className="space-y-0.5">
            {NAV_LINKS.map((link) => (
              <li key={link.href}><Link href={link.href} onClick={() => setOpen(false)} className={linkClass(false)}>{link.label}</Link></li>
            ))}
          </ul>
          <div className="mt-1 flex items-center gap-1">
            <button type="button" className={cn(linkClass(false), "flex-1")} onClick={() => signOut({ callbackUrl: "/" })}>
              <LogOut className="h-4 w-4 shrink-0" aria-hidden />
              Sign out
            </button>
            <ThemeToggle />
          </div>
        </div>
      </aside>
    </>
  );
}
