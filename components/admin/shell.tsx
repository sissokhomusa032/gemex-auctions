"use client";

import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { useState } from "react";
import { logout } from "@/app/[lang]/(auth)/login/actions";
import { Icon, type IconName } from "@/components/ui/icons";

// Same look as the auctioneer dashboard. Every admin menu item has its own address.
const items: { path: string; label: string; icon: IconName }[] = [
  { path: "", label: "Dashboard", icon: "home" },
  { path: "/users", label: "User Management", icon: "attendees" },
  { path: "/auctions", label: "Auctions", icon: "auctions" },
  { path: "/bids", label: "Bids", icon: "sheet" },
  { path: "/live-sessions", label: "Live sessions", icon: "live" },
  { path: "/winners", label: "Winners", icon: "check" },
  { path: "/analytics", label: "Analytics", icon: "analytics" },
];

// The auctioneer pages, grouped as in the auctioneer sidebar. Admins can open all of them.
const groups: { title: string; links: { label: string; icon: IconName; path: string }[] }[] = [
  { title: "Auctions", links: [
    { label: "My auctions", icon: "auctions", path: "auctions" },
    { label: "Go live", icon: "live", path: "live" },
    { label: "My winners", icon: "attendees", path: "winners" },
  ] },
  { title: "Insights", links: [
    { label: "Attendees", icon: "attendees", path: "attendance" },
    { label: "My analytics", icon: "analytics", path: "report" },
  ] },
  { title: "Account", links: [
    { label: "Notifications", icon: "notifications", path: "soon/notifications" },
    { label: "Settings", icon: "settings", path: "account" },
  ] },
];

export function AdminShell({ lang, name, children }: { lang: string; name: string; children: React.ReactNode }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const pathname = usePathname();
  const base = `/${lang}/admin`;
  // Pages below a menu item, such as one auction, keep that item highlighted.
  const current = items.find((i) => i.path && (pathname === `${base}${i.path}` || pathname.startsWith(`${base}${i.path}/`))) ?? items[0];
  const link = (i: (typeof items)[number]) => (
    <Link key={i.label} href={`${base}${i.path}`} title={i.label} onClick={() => setOpen(false)} aria-current={current === i ? "page" : undefined}
      className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold transition ${current === i ? "bg-background text-primary-strong shadow-sm" : "hover:bg-on-inverse/10"}`}>
      <span className="grid w-6 shrink-0 place-content-center"><Icon name={i.icon} /></span>
      <span className={collapsed ? "lg:sr-only" : ""}>{i.label}</span>
    </Link>
  );

  return (
    <div className="-mx-5 -my-12 flex min-h-screen bg-surface">
      {open && <button type="button" aria-label="Close menu" className="fixed inset-0 z-30 bg-foreground/40 lg:hidden" onClick={() => setOpen(false)} />}
      <aside className={`fixed inset-y-0 left-0 z-40 w-64 shrink-0 overflow-y-auto bg-inverse p-3 text-on-inverse transition-all lg:sticky lg:top-0 lg:h-screen ${open ? "" : "max-lg:invisible max-lg:-translate-x-full"} ${collapsed ? "lg:w-20" : ""}`}>
        <div className={`border-b border-on-inverse/15 px-3 pb-4 pt-2 ${collapsed ? "lg:sr-only" : ""}`}>
          <p className="font-display text-xl">GemEx Auctions</p>
          <p className="truncate text-sm opacity-75">{name}</p>
        </div>
        <nav className="grid gap-1 py-3">
          <p className={`px-3 pb-1 text-xs font-bold uppercase tracking-wider opacity-60 ${collapsed ? "lg:sr-only" : ""}`}>Administration</p>
          {items.filter((i) => i.path !== "/users").map(link)}
        </nav>
        <nav>
          {groups.map((group) => (
            <div key={group.title} className="grid gap-1 border-t border-on-inverse/15 py-3">
              <p className={`px-3 pb-1 text-xs font-bold uppercase tracking-wider opacity-60 ${collapsed ? "lg:sr-only" : ""}`}>{group.title}</p>
              {group.title === "Account" && items.filter((i) => i.path === "/users").map(link)}
              {group.links.map((i) => (
                <Link key={i.path} href={`/${lang}/auctioneer/${i.path}`} title={i.label} onClick={() => setOpen(false)}
                  className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold transition hover:bg-on-inverse/10">
                  <span className="grid w-6 shrink-0 place-content-center"><Icon name={i.icon} /></span>
                  <span className={collapsed ? "lg:sr-only" : ""}>{i.label}</span>
                </Link>
              ))}
            </div>
          ))}
        </nav>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-border bg-background px-4 py-3">
          <button type="button" aria-label="Menu" className="rounded-lg border border-border px-3 py-1.5"
            onClick={() => (window.matchMedia("(min-width: 64rem)").matches ? setCollapsed(!collapsed) : setOpen(true))}><Icon name="menu" /></button>
          <p className="min-w-0 truncate font-display text-xl">{current.label}</p>
          <details className="relative ml-auto">
            <summary className="cursor-pointer list-none rounded-lg bg-primary-strong px-3.5 py-2 font-semibold text-on-primary">{name.charAt(0).toUpperCase()}</summary>
            <div className="absolute right-0 z-20 mt-2 w-48 rounded-xl border border-border bg-background p-2 shadow-xl">
              <p className="truncate px-3 py-2">{name}</p>
              <Link href={`/${lang}/auctioneer/account`} className="block rounded-lg px-3 py-2 hover:bg-surface">My profile</Link>
              <button type="button" className="w-full rounded-lg px-3 py-2 text-left hover:bg-surface"
                onClick={() => logout().then(() => { router.replace(`/${lang}`); router.refresh(); })}>Log out</button>
            </div>
          </details>
        </header>
        <div className="flex-1 p-4 sm:p-6">{children}</div>
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-background px-4 py-3 text-xs text-muted sm:px-6">
          <span>© GemEx Auctions</span>
          <a href="mailto:info@gemexauctions.co.tz" className="hover:text-primary-strong">info@gemexauctions.co.tz</a>
        </footer>
      </div>
    </div>
  );
}
