import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Bars, Panel } from "@/components/auctioneer/widgets";
import { getAuctioneer } from "@/lib/auctions";
import { isLocale } from "@/lib/i18n";
import { formatTzs, fromCents, toCents } from "@/lib/money";
import { attendance, auctionItems, reportSessions } from "@/lib/report";
import actions from "@/locales/report-actions.json";
import text from "@/locales/report.json";

const words = {
  en: { choose: "Choose an auction", sales: "Confirmed sales", offered: "Lots", top: "Highest bid per lot", count: "Bids per lot", people: "Attendance per session", bids: "Bids per session", sessions: "Live sessions", results: "Lots, winners and bid history", highest: "Highest bid", leading: "Highest bidder (not confirmed)", added: "Added during live", listed: "Auction lot", waiting: "Not offered yet", open: "Bidding open", closed: "Closed, no winner yet", history: "Bid history", attendees: "Attendees", view: "View" },
  sw: { choose: "Chagua mnada", sales: "Mauzo yaliyothibitishwa", offered: "Bidhaa", top: "Zabuni ya juu kwa bidhaa", count: "Idadi ya zabuni kwa bidhaa", people: "Mahudhurio kwa kikao", bids: "Zabuni kwa kikao", sessions: "Minada ya moja kwa moja", results: "Bidhaa, washindi na historia ya zabuni", highest: "Zabuni ya juu", leading: "Mzabuni wa juu (hajathibitishwa)", added: "Iliongezwa wakati wa matangazo", listed: "Bidhaa ya mnada", waiting: "Haijaanza", open: "Zabuni zimefunguliwa", closed: "Imefungwa, bado hakuna mshindi", history: "Historia ya zabuni", attendees: "Wahudhuriaji", view: "Angalia" },
  zh: { choose: "选择拍卖", sales: "已确认成交额", offered: "拍品", top: "各拍品最高出价", count: "各拍品出价次数", people: "各场出席人数", bids: "各场出价次数", sessions: "直播场次", results: "拍品、中标人与出价记录", highest: "最高出价", leading: "最高出价人（未确认）", added: "直播中添加", listed: "拍卖拍品", waiting: "尚未开拍", open: "竞价中", closed: "已关闭，暂无中标人", history: "出价记录", attendees: "出席人数", view: "查看" },
};

type Props = { params: Promise<{ lang: string }>; searchParams: Promise<{ auction?: string | string[] }> };

async function Analytics({ params, searchParams }: Props) {
  await connection();
  const { lang } = await params;
  const user = await getAuctioneer();
  if (!user) redirect(`/${lang}/login?next=/${lang}/auctioneer/report`);
  if (!isLocale(lang)) notFound();
  const w = words[lang], t = text[lang], a: Record<string, string> = actions[lang];
  const date = new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Dar_es_Salaam" });
  const [all, attended] = await Promise.all([reportSessions(user.id), attendance(user.id)]);
  if (!all.length) return <p className="text-muted">{a.none}</p>;

  // Only the owner's auctions that have had a live session can be chosen. The newest is shown first.
  const auctions = new Map(all.map((s) => [s.auctionId, s.title]));
  const asked = Number((await searchParams).auction);
  const id = auctions.has(asked) ? asked : all[0].auctionId;
  const sessions = all.filter((s) => s.auctionId === id);
  const items = await auctionItems(id);
  const people = (session: number) => attended.filter((p) => p.sessionId === session).length;
  const sold = items.filter((i) => i.winner);
  const sales = fromCents(sold.reduce((sum, i) => sum + toCents(i.winner!.amount), BigInt(0)));
  const bids = items.reduce((sum, i) => sum + i.bids.length, 0);
  const cards: [string, string | number][] = [
    [w.sessions, sessions.length], [w.attendees, sessions.reduce((sum, s) => sum + people(s.id), 0)], [w.offered, items.length],
    [t.accepted, bids], [t.sold, sold.length], [w.sales, formatTzs(sales, lang)],
  ];
  const label = (s: (typeof sessions)[number]) => (s.start ? date.format(s.start) : `#${s.id}`);
  const bidden = items.filter((i) => i.bids.length);

  return (
    <div className="mx-auto grid max-w-6xl gap-4">
      <nav aria-label={w.choose} className="flex gap-2 overflow-x-auto pb-1">
        {[...auctions].map(([key, title]) => (
          <Link key={key} href={`/${lang}/auctioneer/report?auction=${key}`} aria-current={key === id ? "page" : undefined}
            className={`whitespace-nowrap rounded-full border px-4 py-2 text-sm font-semibold ${key === id ? "border-primary bg-primary-strong text-on-primary" : "border-border bg-background"}`}>
            {title} · {all.filter((s) => s.auctionId === key).length}
          </Link>
        ))}
      </nav>
      <h1 className="break-words font-display text-2xl">{auctions.get(id)}</h1>

      <dl className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {cards.map(([name, value]) => (
          <div key={name} className="rounded-2xl border border-border bg-background p-4">
            <dt className="text-sm text-muted">{name}</dt>
            <dd className="mt-1 break-words font-display text-2xl text-primary-strong">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title={w.top}><Bars empty={a.none} data={bidden.map((i) => ({ label: i.name, value: Number(i.bids[0].amount), text: formatTzs(i.bids[0].amount, lang) }))} /></Panel>
        <Panel title={w.count}><Bars empty={a.none} data={bidden.map((i) => ({ label: i.name, value: i.bids.length }))} /></Panel>
        <Panel title={w.people}><Bars empty={a.none} data={sessions.map((s) => ({ label: label(s), value: people(s.id) }))} /></Panel>
        <Panel title={w.bids}><Bars empty={a.none} data={sessions.map((s) => ({ label: label(s), value: s.bids }))} /></Panel>
      </div>

      <Panel title={w.sessions}>
        <ul className="divide-y divide-border">
          {sessions.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <span><b>{label(s)}</b> · {a[s.status] ?? s.status}</span>
              <span className="flex flex-wrap gap-4">
                <Link href={`/${lang}/auctioneer/attendance?session=${s.id}`} className="nav-link">{w.attendees}: {people(s.id)}</Link>
                <Link href={`/${lang}/auctioneer/report/${s.id}`} className="nav-link">{w.view}</Link>
              </span>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel title={w.results}>
        {!items.length && <p className="text-muted">{a.none}</p>}
        <ul className="grid gap-3">
          {items.map((i) => (
            <li key={i.key} className="rounded-lg border border-border p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="break-words font-semibold">{i.name}</h3>
                  <p className="text-xs text-muted">{i.added ? w.added : w.listed}</p>
                </div>
                <span className={`rounded-full px-3 py-1 text-xs font-bold ${i.result === "sold" ? "bg-primary-strong text-on-primary" : "bg-surface"}`}>
                  {i.result === "sold" ? t.sold : i.result === "unsold" ? t.unsold : i.result === "open" ? w.open : i.result === "closed" ? w.closed : w.waiting}
                </span>
              </div>
              <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
                <div><dt className="text-xs text-muted">{w.highest}</dt><dd className="font-semibold tabular-nums">{formatTzs(i.bids[0]?.amount, lang)}</dd></div>
                <div><dt className="text-xs text-muted">{i.winner ? t.winner : w.leading}</dt><dd className="font-semibold">{i.winner?.name ?? i.bids[0]?.name ?? "—"}</dd></div>
                <div><dt className="text-xs text-muted">{t.bids}</dt><dd className="font-semibold">{i.bids.length}</dd></div>
              </dl>
              {i.bids.length > 0 && (
                <details className="mt-3">
                  <summary className="cursor-pointer text-sm font-semibold text-primary-strong">{w.history}</summary>
                  <ol className="mt-2 max-h-64 divide-y divide-border overflow-auto text-sm">
                    {i.bids.map((b, n) => (
                      <li key={n} className="flex flex-wrap justify-between gap-2 py-1.5">
                        <span>{b.name}</span>
                        <span className="tabular-nums"><b>{formatTzs(b.amount, lang)}</b> · {date.format(b.at)}</span>
                      </li>
                    ))}
                  </ol>
                </details>
              )}
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}

export default function ReportsPage({ params, searchParams }: PageProps<"/[lang]/auctioneer/report">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-background" />}>
      <Analytics params={params} searchParams={searchParams} />
    </Suspense>
  );
}
