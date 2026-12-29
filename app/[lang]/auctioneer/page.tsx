import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Bars, Panel } from "@/components/auctioneer/widgets";
import { getAuctioneer } from "@/lib/auctions";
import { getOverview } from "@/lib/dashboard";
import { getDictionary, isLocale } from "@/lib/i18n";
import { formatTzs, fromCents, toCents } from "@/lib/money";
import { attendance, reportSessions } from "@/lib/report";
import actions from "@/locales/report-actions.json";
import text from "@/locales/report.json";

const words = {
  en: { results: "Your results so far", sales: "Confirmed sales", sessions: "Live sessions", recent: "Latest live sessions", people: "Attendance per session", bids: "Bids per session", view: "View results", all: "See all analytics" },
  sw: { results: "Matokeo yako hadi sasa", sales: "Mauzo yaliyothibitishwa", sessions: "Minada ya moja kwa moja", recent: "Minada ya karibuni ya moja kwa moja", people: "Mahudhurio kwa kikao", bids: "Zabuni kwa kikao", view: "Angalia matokeo", all: "Angalia takwimu zote" },
  zh: { results: "累计成绩", sales: "已确认成交额", sessions: "直播场次", recent: "最近的直播", people: "各场出席人数", bids: "各场出价次数", view: "查看结果", all: "查看全部数据" },
};

async function Overview({ params }: { params: PageProps<"/[lang]/auctioneer">["params"] }) {
  await connection();
  const { lang } = await params;
  const user = await getAuctioneer();
  if (!user) redirect(`/${lang}/login?next=/${lang}/auctioneer`);
  if (!isLocale(lang)) notFound();

  const [data, sessions, attended] = await Promise.all([getOverview(user.id), reportSessions(user.id), attendance(user.id)]);
  const d = getDictionary(lang);
  const t = d.dashboard, r = text[lang], w = words[lang], a: Record<string, string> = actions[lang];
  const date = new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Dar_es_Salaam" });
  const people = (id: number) => attended.filter((p) => p.sessionId === id).length;
  const sales = fromCents(sessions.reduce((sum, s) => sum + toCents(s.sales), BigInt(0)));
  // Only sessions that really started have results.
  const held = sessions.filter((s) => s.start);
  const latest = held.slice(0, 5);
  const name = (s: (typeof sessions)[number]) => `${s.title} · ${date.format(s.start!)}`;
  const figures: [string, string | number, string][] = [
    [w.sales, formatTzs(sales, lang), "report"],
    [r.sold, held.reduce((sum, s) => sum + s.sold, 0), "report"],
    [r.accepted, held.reduce((sum, s) => sum + s.bids, 0), "report"],
    [t.attendees, attended.length, "attendance"],
    [w.sessions, held.length, "live"],
    [t.total, data.total, "auctions"],
  ];

  return (
    <div className="mx-auto grid max-w-6xl gap-5">
      <section className="grid gap-3">
        <h2 className="font-display text-lg">{w.results}</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          {figures.map(([label, value, page]) => (
            <Link key={label} href={`/${lang}/auctioneer/${page}`} className="rounded-2xl border border-border bg-background p-5 hover:border-primary">
              <span className="block text-sm text-muted">{label}</span>
              <span className="mt-1 block break-words font-display text-3xl text-primary-strong">{value}</span>
            </Link>
          ))}
        </div>
      </section>

      <Panel title={w.recent}>
        {!latest.length ? <p className="text-muted">{a.none}</p> : (
          <ul className="divide-y divide-border">
            {latest.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="break-words font-semibold">{s.title}</p>
                  <p className="text-sm text-muted">{date.format(s.start!)} · {a[s.status] ?? s.status}</p>
                </div>
                <p className="text-sm tabular-nums">{t.attendees}: <b>{people(s.id)}</b> · {r.bids}: <b>{s.bids}</b> · {r.sold}: <b>{s.sold}</b> · <b>{formatTzs(s.sales, lang)}</b></p>
                <Link href={`/${lang}/auctioneer/report/${s.id}`} className="nav-link">{w.view}</Link>
              </li>
            ))}
          </ul>
        )}
        <Link href={`/${lang}/auctioneer/report`} className="nav-link mt-3 inline-block">{w.all}</Link>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title={w.people}><Bars empty={a.none} data={latest.map((s) => ({ label: name(s), value: people(s.id) }))} /></Panel>
        <Panel title={w.bids}><Bars empty={a.none} data={latest.map((s) => ({ label: name(s), value: s.bids }))} /></Panel>
        <Panel title={t.schedule}>
          {!data.schedule.length ? <p className="text-muted">{t.empty}</p> : (
            <ul className="divide-y divide-border">
              {data.schedule.map((item) => (
                <li key={item.id}>
                  <Link href={`/${lang}/auctioneer/${item.id}`} className="flex flex-wrap justify-between gap-2 py-3 hover:text-primary-strong">
                    <span className="min-w-0 break-words font-semibold">{item.title}</span>
                    <span className="text-sm text-muted">{date.format(item.startsAt)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title={t.status}>
          <Bars empty={t.empty} data={[{ label: t.draft, value: data.draft }, { label: t.upcoming, value: data.upcoming }, { label: t.past, value: data.past }]} />
        </Panel>
      </div>
    </div>
  );
}

export default function DashboardPage({ params }: PageProps<"/[lang]/auctioneer">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-background" />}>
      <Overview params={params} />
    </Suspense>
  );
}
