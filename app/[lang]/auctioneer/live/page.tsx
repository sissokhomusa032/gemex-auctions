import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { GoLive } from "@/components/auctioneer/go-live";
import { getAuctioneer, listAuctions } from "@/lib/auctions";
import { isLocale } from "@/lib/i18n";
import { formatTzs } from "@/lib/money";
import { attendance, reportSessions } from "@/lib/report";
import actions from "@/locales/report-actions.json";
import text from "@/locales/report.json";
import "@/components/auctioneer/auction-table.css";

const words = {
  en: { hint: "Attendance, time on air, bids and sales for every live session.", sessions: "Live sessions", liveNow: "Live now", open: "Open live room", view: "View insights", preview: "Preview auction", sales: "Sales" },
  sw: { hint: "Mahudhurio, muda wa matangazo, zabuni na mauzo ya kila mnada wa moja kwa moja.", sessions: "Minada ya moja kwa moja", liveNow: "Inaendelea sasa", open: "Fungua chumba cha mnada", view: "Angalia takwimu", preview: "Angalia mnada", sales: "Mauzo" },
  zh: { hint: "每场直播的出席人数、直播时长、出价和成交额。", sessions: "直播场次", liveNow: "直播中", open: "进入直播间", view: "查看数据", preview: "预览拍卖", sales: "成交额" },
};

const duration = (seconds: number) =>
  [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map((n) => String(n).padStart(2, "0")).join(":");

async function Insights({ params }: { params: Promise<{ lang: string }> }) {
  await connection();
  const { lang } = await params;
  const user = await getAuctioneer();
  if (!user) redirect(`/${lang}/login?next=/${lang}/auctioneer/live`);
  if (!isLocale(lang)) notFound();
  const w = words[lang], t = text[lang], a: Record<string, string> = actions[lang];
  const date = new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Dar_es_Salaam" });
  const [sessions, attended, auctions] = await Promise.all([reportSessions(user.id), attendance(user.id), listAuctions(user.id)]);
  const viewers = new Map<number, number>();
  for (const p of attended) viewers.set(p.sessionId, (viewers.get(p.sessionId) ?? 0) + 1);
  const onAir = sessions.find((s) => s.status === "live" || s.status === "paused");
  const total = (key: "bids" | "sold") => sessions.reduce((sum, s) => sum + s[key], 0);
  const cards: [string, number][] = [[w.sessions, sessions.length], [t.viewers, attended.length], [t.accepted, total("bids")], [t.sold, total("sold")]];

  return (
    <div className="erp-page">
      {/* While a broadcast is on air, there is nothing new to start. */}
      {onAir
        ? <div className="erp-head"><Link href={`/${lang}/auctioneer/live/${onAir.id}`} className="erp-btn is-primary">{w.open}</Link></div>
        : <GoLive lang={lang} options={auctions.map((x) => ({ id: x.id, label: `${x.title} · ${date.format(x.startsAt)}`, published: x.published, closed: Boolean(x.closed) }))} />}
      <p className="text-sm text-muted">{w.hint}</p>

      <div className="erp-cards">
        {cards.map(([label, value]) => (
          <div key={label} className="erp-card">
            <span className="erp-card-title">{label}</span>
            <span className="erp-card-count">{value}</span>
          </div>
        ))}
      </div>

      {!sessions.length ? <div className="erp-empty"><p>{a.none}</p></div> : (
        <ul className="grid gap-3">
          {sessions.map((s) => {
            const running = s.status === "live" || s.status === "paused";
            const figures: [string, string | number][] = [
              [t.viewers, viewers.get(s.id) ?? 0], [t.total, s.start ? duration(s.seconds) : "—"], [t.accepted, s.bids], [t.sold, s.sold], [w.sales, formatTzs(s.sales, lang)],
            ];
            return (
              <li key={s.id} className="grid gap-3 rounded-lg border border-border bg-background p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="break-words font-semibold">{s.title}</h2>
                    <p className="text-sm text-muted">{s.start ? date.format(s.start) : "—"}</p>
                  </div>
                  <span className={`erp-badge ${running ? "is-published" : ""}`}>{s.status === "live" ? w.liveNow : a[s.status] ?? s.status}</span>
                </div>
                <dl className="grid grid-cols-2 gap-3 text-sm md:grid-cols-5">
                  {figures.map(([label, value]) => (
                    <div key={label}>
                      <dt className="text-xs text-muted">{label}</dt>
                      <dd className="font-semibold tabular-nums">{value}</dd>
                    </div>
                  ))}
                </dl>
                <div className="flex flex-wrap gap-2">
                  <Link href={`/${lang}/auctioneer/report/${s.id}`} className="erp-btn is-primary">{w.view}</Link>
                  <Link href={`/${lang}/auctioneer/${s.auctionId}`} className="erp-btn">{w.preview}</Link>
                  {(running || s.status === "ready") && <Link href={`/${lang}/auctioneer/live/${s.id}`} className="erp-btn">{w.open}</Link>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export default function LiveIndex({ params }: PageProps<"/[lang]/auctioneer/live">) {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-xl bg-background" />}>
      <Insights params={params} />
    </Suspense>
  );
}
