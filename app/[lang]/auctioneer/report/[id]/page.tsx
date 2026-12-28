import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getAuctioneer } from "@/lib/auctions";
import { isLocale } from "@/lib/i18n";
import { getSession } from "@/lib/live";
import { formatTzs, fromCents, toCents } from "@/lib/money";
import { presenterStage } from "@/lib/stage";
import { attendance, sessionReport } from "@/lib/report";
import actions from "@/locales/report-actions.json";
import text from "@/locales/report.json";

const duration = (seconds: number) =>
  [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map((n) => String(n).padStart(2, "0")).join(":");
const money = (value: unknown) => Number(value).toLocaleString("en-US");

function Table({ head, rows, empty }: { head: string[]; rows: React.ReactNode[][]; empty: string }) {
  if (!rows.length) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <div className="max-h-[32rem] overflow-auto rounded-lg border border-border bg-background">
      <table className="w-full text-left text-sm">
        <thead className="sticky top-0 bg-surface">
          <tr>{head.map((h, i) => <th key={i} className="whitespace-nowrap px-3 py-2">{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="border-t border-border">{row.map((cell, j) => <td key={j} className="px-3 py-2">{cell}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Figures({ items }: { items: [string, React.ReactNode][] }) {
  return (
    <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {items.map(([label, value]) => (
        <div key={label} className="rounded-lg border border-border bg-background p-3">
          <dt className="text-xs text-muted">{label}</dt>
          <dd className="font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

const Part = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="grid gap-3">
    <h2 className="text-lg font-semibold">{title}</h2>
    {children}
  </section>
);

async function Report({ params }: { params: Promise<{ lang: string; id: string }> }) {
  await connection();
  const { lang, id } = await params;
  const user = await getAuctioneer();
  if (!user) redirect(`/${lang}/login?next=/${lang}/auctioneer/report/${id}`);
  // Only the owner of the auction can read its report.
  const session = isLocale(lang) && Number.isSafeInteger(Number(id)) ? await getSession(Number(id), user.id) : null;
  if (!session || !isLocale(lang)) notFound();

  const t = text[lang], a: Record<string, string> = actions[lang];
  const r = await sessionReport(session.id);
  const stage = await presenterStage(session.id, user.id);
  const attendees = (await attendance(user.id)).filter((p) => p.sessionId === session.id).length;
  // Confirmed sales only, added as whole cents.
  const sales = formatTzs(fromCents(r.rounds.reduce((sum, x) => sum + toCents(String(x.amount ?? "0")), BigInt(0))), lang);
  const format = new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "medium", timeZone: "Africa/Dar_es_Salaam" });
  const date = (value: Date | null) => (value ? format.format(value) : "—");

  // One line per viewer, adding up all of that person's visits.
  const viewers = [...new Set(r.stays.map((s) => s.userId))].map((userId) => {
    const own = r.stays.filter((s) => s.userId === userId);
    return {
      name: own[0].name, visits: own.length, seconds: own.reduce((sum, s) => sum + s.seconds, 0),
      active: !r.ended && own.some((s) => !s.left),
    };
  });

  const detail = (action: string, details: unknown) => {
    if (!details) return "";
    if (action === "manual_presented") return `${t.lot} ${details}`;
    try {
      const d = JSON.parse(String(details)) as { amount?: number; reason?: string };
      return [d.amount ? `TZS ${money(d.amount)}` : "", d.reason ? a[d.reason] ?? d.reason : ""].filter(Boolean).join(" · ");
    } catch {
      return "";
    }
  };

  return (
    <div className="grid gap-8">
      <div>
        <Link href={`/${lang}/auctioneer/report`} className="nav-link">← {t.title}</Link>
        <h1 className="mt-2 text-xl font-semibold">{session.title}</h1>
        <p className="text-sm text-muted">{session.location}</p>
        <div className="mt-3 flex flex-wrap gap-4">
          {stage && <Link href={`/${lang}/auctioneer/${stage.auctionId}`} className="nav-link">{{ en: "Preview auction", sw: "Angalia mnada", zh: "预览拍卖" }[lang]}</Link>}
          {["ready", "live", "paused"].includes(session.status) && <Link href={`/${lang}/auctioneer/live/${session.id}`} className="nav-link">{{ en: "Open live room", sw: "Fungua chumba cha mnada", zh: "进入直播间" }[lang]}</Link>}
        </div>
      </div>

      <Part title={t.summary}>
        <Figures items={[
          [t.status, a[session.status] ?? session.status], [t.scheduled, date(r.scheduled)], [t.start, date(r.start)], [t.ended, date(r.ended)],
          [t.total, duration(r.total)], [t.paused, duration(r.paused)], [t.active, duration(r.active)], [`${t.pauses} / ${t.resumes}`, `${r.pauses} / ${r.resumes}`],
        ]} />
      </Part>

      <Part title={t.viewers}>
        <Figures items={[
          [{ en: "Attendees", sw: "Wahudhuriaji", zh: "出席人数" }[lang], <Link key="a" href={`/${lang}/auctioneer/attendance?session=${session.id}`} className="nav-link">{attendees}</Link>],
          [t.unique, r.unique], [t.visits, r.visitCount], [t.current, r.current], [t.peak, r.peak], [t.average, duration(r.average)],
        ]} />
        <Table empty={a.none} head={[t.name, t.visits, t.duration, t.current]}
          rows={viewers.map((v) => [v.name, v.visits, duration(v.seconds), v.active ? "●" : "—"])} />
        <Table empty={a.none} head={[t.name, t.joined, t.left, t.duration]}
          rows={r.stays.map((s) => [s.name, date(s.joined), date(s.left), duration(s.seconds)])} />
      </Part>

      <Part title={t.activity}>
        <Figures items={[
          [t.presented, r.presented], [t.opened, r.opened], [t.closed, r.closed], [t.accepted, r.accepted],
          [t.rejected, r.rejected], [t.sold, r.sold], [t.unsold, r.unsold],
          [{ en: "Sales", sw: "Mauzo", zh: "成交额" }[lang], sales],
        ]} />
        <Table empty={a.none} head={[t.lot, t.opens, t.closes, t.bids, t.result, t.winner, t.amount]}
          rows={r.rounds.map((x) => [
            x.lot, date(x.opened_at), date(x.closed_at),
            Number(x.bids), x.outcome === "sold" ? t.sold : x.outcome === "unsold" ? t.unsold : "—",
            x.winner ?? "—", x.amount == null ? "—" : money(x.amount),
          ])} />
      </Part>

      <Part title={t.presentations}>
        <Table empty={a.none} head={[t.lot, t.shownAt, t.onScreen]}
          rows={r.presentations.map((p) => [p.lot || "—", date(p.from), duration(p.seconds)])} />
      </Part>

      <Part title={t.bidHistory}>
        <Table empty={a.none} head={[t.time, t.lot, t.bidder, t.amount]}
          rows={r.bids.map((b) => [date(b.created_at), b.lot ?? "—", b.full_name, money(b.amount)])} />
      </Part>

      <Part title={t.timeline}>
        <Table empty={a.none} head={["", "", t.name, t.lot, ""]}
          rows={r.events.map((e) => [date(e.created_at), a[e.action] ?? e.action, e.full_name ?? "—", e.lot || "—", detail(e.action, e.details)])} />
      </Part>
    </div>
  );
}

export default function ReportPage({ params }: PageProps<"/[lang]/auctioneer/report/[id]">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-background" />}>
      <Report params={params} />
    </Suspense>
  );
}
