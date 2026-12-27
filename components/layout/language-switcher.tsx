"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/ui/icons";
import { locales, localeNames, type Locale } from "@/lib/i18n";

export function LanguageSwitcher({ current, label }: { current: string; label: string }) {
  const rest = usePathname().split("/").slice(2).join("/");
  const [open, setOpen] = useState(false);

  return (
    <div className="relative font-sans text-sm font-semibold text-foreground" onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
      <button type="button" aria-label={label} aria-expanded={open} onClick={() => setOpen(!open)}
        className="flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-1.5 transition hover:border-primary">
        <Icon name="language" className="size-4 text-muted" />
        {localeNames[current as Locale]}
        <Icon name="down" className={`size-4 text-muted transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <>
          {/* Clicking anywhere else closes the menu. */}
          <div aria-hidden="true" className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <ul className="absolute right-0 z-50 mt-2 w-44 rounded-lg border border-border bg-background p-1 shadow-lg">
            {locales.map((lang) => (
              <li key={lang}>
                <Link
                  href={`/${lang}${rest ? `/${rest}` : ""}`}
                  onClick={() => setOpen(false)}
                  aria-current={lang === current ? "true" : undefined}
                  className="flex items-center justify-between gap-3 rounded-md px-3 py-2 hover:bg-surface aria-[current]:text-primary-strong"
                >
                  {localeNames[lang]}
                  {lang === current && <Icon name="check" className="size-4" />}
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
