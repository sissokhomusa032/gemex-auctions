import Link from "next/link";
import { getDictionary } from "@/lib/i18n";

const words = {
  en: { explore: "Explore", legal: "Legal", contact: "Contact", terms: "Terms of use", privacy: "Privacy policy" },
  sw: { explore: "Tembelea", legal: "Sheria", contact: "Wasiliana nasi", terms: "Masharti ya matumizi", privacy: "Sera ya faragha" },
  zh: { explore: "浏览", legal: "法律条款", contact: "联系我们", terms: "使用条款", privacy: "隐私政策" },
} as const;

export function Footer({ lang }: { lang: string }) {
  const t = getDictionary(lang).common;
  const w = words[lang as keyof typeof words] ?? words.en;
  const columns = [
    { title: w.explore, links: [[`/${lang}`, t.home], [`/${lang}/login`, t.login], [`/${lang}/register`, t.register]] },
    { title: w.legal, links: [[`/${lang}/terms`, w.terms], [`/${lang}/privacy`, w.privacy]] },
  ];

  return (
    <footer className="border-t-4 border-primary bg-stage px-5 pt-14 pb-8 text-on-inverse">
      <div className="mx-auto grid max-w-6xl gap-10 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1.5fr]">
        <div>
          <p className="font-display text-3xl">{t.brand}</p>
          <p className="mt-3 max-w-xs opacity-80">{t.tagline}</p>
        </div>
        {columns.map((c) => (
          <nav key={c.title} aria-label={c.title}>
            <h2 className="font-bold">{c.title}</h2>
            <ul className="mt-3 space-y-2">
              {c.links.map(([href, label]) => (
                <li key={href}><Link href={href} className="opacity-80 hover:underline hover:opacity-100">{label}</Link></li>
              ))}
            </ul>
          </nav>
        ))}
        <div>
          <h2 className="font-bold">{w.contact}</h2>
          <p className="mt-3 opacity-80">{t.location}</p>
          <a href="mailto:info@gemexauctions.co.tz" className="break-all underline">info@gemexauctions.co.tz</a>
        </div>
      </div>
      <p className="mx-auto mt-12 max-w-6xl border-t border-on-inverse/20 pt-6 text-sm opacity-70">© {t.brand}</p>
    </footer>
  );
}
