import type { Metadata } from "next";
import { Manrope, Marcellus } from "next/font/google";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AppBar } from "@/components/layout/app-bar";
import { HideOnDashboard } from "@/components/layout/hide-on-dashboard";
import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { getDictionary, isLocale, locales } from "@/lib/i18n";
import "../globals.css";

const manrope = Manrope({ variable: "--font-manrope", subsets: ["latin"] });
const marcellus = Marcellus({ variable: "--font-marcellus", subsets: ["latin"], weight: "400" });

export function generateStaticParams() {
  return locales.map((lang) => ({ lang }));
}

export async function generateMetadata({ params }: LayoutProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(lang).common.brand, other: { google: "notranslate" } };
}

export default async function RootLayout({ children, params }: LayoutProps<"/[lang]">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const t = getDictionary(lang).common;

  return (
    <html lang={lang} translate="no" className={`${manrope.variable} ${marcellus.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <HideOnDashboard>
        <Suspense>
          <AppBar lang={lang} t={{ brand: t.brand, home: t.home, menu: t.menu, login: t.login, register: t.register, logout: t.logout }}>
            <LanguageSwitcher current={lang} label={t.language} />
          </AppBar>
        </Suspense>
        </HideOnDashboard>
        <main className="flex-1 px-5 py-12">{children}</main>
        <HideOnDashboard>
        <footer className="bg-inverse px-5 py-10 text-on-inverse">
          <div className="mx-auto flex max-w-6xl flex-col gap-6 sm:flex-row sm:justify-between">
            <div>
              <p className="font-display text-2xl">{t.brand}</p>
              <p className="mt-2 max-w-sm">{t.tagline}</p>
            </div>
            <div className="sm:text-right">
              <p>{t.location}</p>
              <a href="mailto:info@gemexauctions.co.tz" className="underline">info@gemexauctions.co.tz</a>
            </div>
          </div>
        </footer>
        </HideOnDashboard>
      </body>
    </html>
  );
}
