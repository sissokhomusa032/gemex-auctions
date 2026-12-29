"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { AccountNav } from "./account-nav";

type Props = {
  lang: string;
  t: { brand: string; home: string; menu: string; login: string; register: string; logout: string };
  children?: React.ReactNode; // the language switcher
};

export function AppBar({ lang, t, children }: Props) {
  const pathname = usePathname();
  // The menu belongs to the page it was opened on, so it closes after navigation.
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  const open = openedOn === pathname;
  const line = "h-0.5 w-5 bg-foreground transition";

  return (
    <header className="sticky top-0 z-20 border-b border-border bg-background px-5">
      <div className="mx-auto flex min-h-16 max-w-6xl flex-wrap items-center gap-x-3 py-2">
        <Link href={`/${lang}`} aria-label={t.brand} className="mr-auto flex flex-col items-center leading-none text-foreground [font-family:Arial,Helvetica,sans-serif]">
          <span className="text-2xl font-bold tracking-tight">GemEx</span>
          <span className="mt-0.5 pl-[0.35em] text-[9px] tracking-[0.35em] text-primary-strong">AUCTIONS</span>
        </Link>
        <nav className={`${open ? "flex" : "hidden"} order-last w-full flex-col items-stretch gap-3 border-t border-border py-4 text-center md:order-none md:flex md:w-auto md:flex-row md:items-center md:gap-7 md:border-0 md:py-0`}>
          <Link href={`/${lang}`} className="nav-link">{t.home}</Link>
          <AccountNav lang={lang} t={{ login: t.login, register: t.register, logout: t.logout }} />
        </nav>
        {children}
        <button type="button" aria-label={t.menu} aria-expanded={open} onClick={() => setOpenedOn(open ? null : pathname)} className="grid size-10 place-content-center gap-1.5 rounded-lg border border-border md:hidden">
          <span className={`${line} ${open ? "translate-y-2 rotate-45" : ""}`} />
          <span className={`${line} ${open ? "opacity-0" : ""}`} />
          <span className={`${line} ${open ? "-translate-y-2 -rotate-45" : ""}`} />
        </button>
      </div>
    </header>
  );
}
