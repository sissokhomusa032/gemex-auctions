"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { logout } from "@/app/[lang]/(auth)/login/actions";
import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { Icon, type IconName } from "@/components/ui/icons";
import type { Dictionary } from "@/lib/i18n";

type Props = { lang: string; name: string; alerts: number; t: Dictionary["dashboard"]; logoutLabel: string; brand: string; liveId: number | null; admin?: boolean; children: React.ReactNode };

export function DashboardShell({ lang, name, alerts, t, logoutLabel, brand, liveId, admin, children }: Props) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const base = `/${lang}/auctioneer`;
  // Pages under /soon are not built yet.
  const groups: { title: string; items: { label: string; icon: IconName; href: string }[] }[] = [
    { title: t.groupMain, items: [{ label: t.home, icon: "home", href: base }] },
    { title: t.groupAuctions, items: [
      { label: t.auctions, icon: "auctions", href: `${base}/auctions` },
      { label: t.live, icon: "live", href: `${base}/live` },
      { label: ({ sw: "Washindi", zh: "中标人" } as Record<string, string>)[lang] ?? "Winners", icon: "attendees", href: `${base}/winners` },
    ] },
    { title: t.groupInsights, items: [
      { label: t.attendees, icon: "attendees", href: `${base}/attendance` },
      { label: t.analytics, icon: "analytics", href: `${base}/report` },
    ] },
    { title: t.groupAccount, items: [
      { label: t.notifications, icon: "notifications", href: `${base}/soon/notifications` },
      { label: t.settings, icon: "settings", href: `${base}/account` },
    ] },
  ];
  // Admins also get their own menu group, after Main.
  const adminBase = `/${lang}/admin`;
  if (admin) groups.splice(1, 0, { title: "Administration", items: [
    { label: "Admin dashboard", icon: "home", href: adminBase },
    { label: "All auction rooms", icon: "live", href: `${adminBase}/auctions` },
    { label: "All winners", icon: "check", href: `${adminBase}/winners` },
    { label: "Site analytics", icon: "analytics", href: `${adminBase}/analytics` },
  ] });
  if (admin) groups[groups.length - 1].items.unshift({ label: "User Management", icon: "attendees", href: `${adminBase}/users` });
  const items = groups.flatMap((g) => g.items);
  // Any page without its own menu item (such as editing an auction) belongs to My Auctions.
  // A single report belongs to the analytics item.
  const page = pathname.startsWith(`${base}/report/`) ? `${base}/report` : pathname;
  const listed = items.some((i) => i.href === page);
  const isActive = (href: string) => page === href || (!listed && href === `${base}/auctions`);
  const current = items.find((i) => isActive(i.href))?.label ?? t.home;
  const account = `${base}/account`;
  const row = "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold";

  return (
    <div className="-mx-5 -my-12 flex min-h-screen bg-surface">
      {open && <button type="button" aria-label={t.collapse} className={`fixed inset-0 z-30 bg-foreground/40 lg:hidden`} onClick={() => setOpen(false)} />}
      <aside className={`fixed inset-y-0 left-0 z-40 w-64 shrink-0 overflow-y-auto bg-inverse p-3 text-on-inverse transition-all lg:static ${open ? "" : "max-lg:invisible max-lg:-translate-x-full"} ${collapsed ? "lg:w-20" : ""}`}>
        <div className={`border-b border-on-inverse/15 px-3 pb-4 pt-2 ${collapsed ? "lg:sr-only" : ""}`}>
          <p className="font-display text-xl">{brand}</p>
          <p className="truncate text-sm opacity-75">{name}</p>
        </div>
        <nav>
          {groups.map((group) => (
            <div key={group.title} className="grid gap-1 border-b border-on-inverse/15 py-3 last:border-b-0">
              <p className={`px-3 pb-1 text-xs font-bold uppercase tracking-wider opacity-60 ${collapsed ? "lg:sr-only" : ""}`}>{group.title}</p>
              {group.items.map((i) => {
            const content = (
              <>
                <span className="grid w-6 shrink-0 place-content-center"><Icon name={i.icon} /></span>
                <span className={collapsed ? "lg:sr-only" : ""}>{i.label}</span>
              </>
            );
            return (
              <Link key={i.label} href={i.href} title={i.label} onClick={() => setOpen(false)} aria-current={isActive(i.href) ? "page" : undefined}
                className={`${row} transition ${isActive(i.href) ? "bg-background text-primary-strong shadow-sm" : "hover:bg-on-inverse/10"}`}>{content}</Link>
            );
              })}
            </div>
          ))}
        </nav>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center gap-3 border-b border-border bg-background px-4 py-3">
          <button type="button" aria-label={t.collapse} className="rounded-lg border border-border px-3 py-1.5"
            onClick={() => (window.matchMedia("(min-width: 64rem)").matches ? setCollapsed(!collapsed) : setOpen(true))}><Icon name="menu" /></button>
          <p className="min-w-0 truncate font-display text-xl">{current}</p>
          <div className="ml-auto flex items-center gap-3">
            {/* A wave from the centre: a broadcast is on air. */}
            {liveId && (
              <Link href={`${base}/live/${liveId}`} title={t.live} aria-label={t.live} className="flex items-center gap-2 text-xs font-bold text-danger">
                <span className="relative grid size-6 place-content-center">
                  <span className="absolute inset-0 animate-ping rounded-full bg-danger opacity-40 motion-reduce:animate-none" />
                  <span className="relative size-3 rounded-full bg-danger" />
                </span>
                LIVE
              </Link>
            )}
            <LanguageSwitcher current={lang} label="Language" />
          </div>
          <span className="relative text-muted" role="img" title={`${t.soonAlert}: ${alerts}`} aria-label={`${t.soonAlert}: ${alerts}`}>
            <Icon name="notifications" className="size-6" />
            {alerts > 0 && <span className="absolute -right-1 -top-1 rounded-full bg-danger px-1.5 text-xs text-on-primary">{alerts}</span>}
          </span>
          <details className="relative">
            <summary className="cursor-pointer list-none rounded-lg bg-primary-strong px-3.5 py-2 font-semibold text-on-primary">{name.charAt(0).toUpperCase()}</summary>
            <div className="absolute right-0 z-20 mt-2 w-48 rounded-xl border border-border bg-background p-2 shadow-xl">
              <Link href={account} className="block truncate rounded-lg px-3 py-2 hover:bg-surface">{name}</Link>
              <button type="button" className="w-full rounded-lg px-3 py-2 text-left hover:bg-surface"
                onClick={() => logout().then(() => { router.replace(`/${lang}`); router.refresh(); })}>{logoutLabel}</button>
            </div>
          </details>
        </header>
        <div className="flex-1 p-4 sm:p-6">{children}</div>
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-background px-4 py-3 text-xs text-muted sm:px-6">
          <span>© {brand}</span>
          <a href="mailto:info@gemexauctions.co.tz" className="hover:text-primary-strong">info@gemexauctions.co.tz</a>
        </footer>
      </div>
    </div>
  );
}
