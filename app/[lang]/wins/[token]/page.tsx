import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { formatDate, toLang, words } from "@/lib/email-templates";
import { formatTzs } from "@/lib/money";
import { winByToken } from "@/lib/winners";

// A private page: kept out of search engines, and the link is not passed on to other sites.
export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

const extra = {
  en: { badge: "You won this auction", next: "What happens next", steps: ["Read the payment instructions and pay.", "Arrange collection or delivery.", "Contact us if you have a question."] },
  sw: { badge: "Umeshinda mnada huu", next: "Hatua zinazofuata", steps: ["Soma maelekezo ya malipo na ulipe.", "Panga kuchukua au kuletewa.", "Wasiliana nasi ukiwa na swali."] },
  zh: { badge: "您已中标", next: "后续步骤", steps: ["阅读付款说明并付款。", "安排自取或配送。", "如有疑问请联系我们。"] },
};

async function Win({ params }: { params: Promise<{ lang: string; token: string }> }) {
  await connection();
  const { lang: raw, token } = await params;
  const lang = toLang(raw);
  const win = await winByToken(token, lang);
  if (!win) notFound();
  const t = words[lang], x = extra[lang];
  const facts: [string, string][] = [[t.lot, win.lotNumber], [t.date, formatDate(win.startsAt, lang)]];
  const blocks: [string, string][] = [[t.payment, win.payment || t.later], [t.collection, win.collection || t.later], [t.contact, win.contact]];

  return (
    <article className="mx-auto grid max-w-2xl gap-5">
      <header className="rounded-3xl bg-surface p-6 text-center">
        <p className="text-sm font-bold uppercase tracking-wider text-success">✓ {x.badge}</p>
        <h1 className="mt-2 break-words font-display text-3xl">{t.mail.winner.heading.replace("{name}", () => win.winnerName)}</h1>
        <p className="mt-2 text-muted">{t.mail.winner.body}</p>
        <p className="mt-4 text-sm text-muted">{t.amount}</p>
        <p className="text-3xl font-bold tabular-nums text-primary-strong">{formatTzs(win.amount, lang)}</p>
      </header>

      <section className="grid gap-4 rounded-2xl border border-border p-5">
        {win.images.length > 0 && (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {win.images.map((id) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={id} src={`/api/media/${id}`} alt={win.item} className="aspect-square w-full rounded-xl object-cover" />
            ))}
          </div>
        )}
        <div>
          <p className="break-words text-sm text-muted">{win.title}</p>
          <h2 className="break-words font-display text-2xl">{win.item}</h2>
          {win.description && <p className="mt-2 whitespace-pre-line break-words">{win.description}</p>}
        </div>
        <dl className="grid gap-3 sm:grid-cols-2">
          {facts.map(([label, value]) => (
            <div key={label} className="rounded-lg bg-surface p-3">
              <dt className="text-xs text-muted">{label}</dt>
              <dd className="font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="rounded-2xl border border-border p-5">
        <h2 className="font-display text-2xl">{x.next}</h2>
        <ol className="mt-3 list-decimal space-y-1 pl-5">{x.steps.map((step) => <li key={step}>{step}</li>)}</ol>
        {blocks.map(([label, value]) => (
          <div key={label} className="mt-5 border-t border-border pt-4">
            <h3 className="font-semibold">{label}</h3>
            <p className="mt-1 whitespace-pre-line break-words">{value}</p>
          </div>
        ))}
      </section>

      <Link href={`/${lang}/auctions/${win.auctionId}`} className="btn justify-self-center">{t.view}</Link>
    </article>
  );
}

export default function WinPage({ params }: { params: Promise<{ lang: string; token: string }> }) {
  return (
    <Suspense fallback={<div className="mx-auto h-96 max-w-2xl animate-pulse rounded-3xl bg-surface" />}>
      <Win params={params} />
    </Suspense>
  );
}
