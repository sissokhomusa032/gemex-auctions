import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getAuctioneer } from "@/lib/auctions";
import { isLocale } from "@/lib/i18n";
import { attendance } from "@/lib/report";
import actions from "@/locales/report-actions.json";
import text from "@/locales/report.json";
import "@/components/auctioneer/auction-table.css";

const words = {
  en: { hint: "Who attended each live session, and for how long.", attendances: "Attendances", people: "Different people", sessions: "Sessions attended", average: "Average time", joined: "First seen", seen: "Last seen", time: "Time attended", all: "Show all sessions", report: "View insights" },
  sw: { hint: "Nani alihudhuria kila mnada wa moja kwa moja, na kwa muda gani.", attendances: "Mahudhurio", people: "Watu tofauti", sessions: "Minada iliyohudhuriwa", average: "Wastani wa muda", joined: "Alionekana kwanza", seen: "Alionekana mwisho", time: "Muda aliohudhuria", all: "Onyesha minada yote", report: "Angalia takwimu" },
  zh: { hint: "每场直播的出席人员及停留时长。", attendances: "出席人次", people: "出席人数", sessions: "有人出席的场次", average: "平均时长", joined: "首次出现", seen: "最后出现", time: "出席时长", all: "显示所有场次", report: "查看数据" },
};

const duration = (seconds: number) =>
  [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map((n) => String(n).padStart(2, "0")).join(":");

type Props = { params: Promise<{ lang: string }>; searchParams: Promise<{ session?: string | string[] }> };

async function Attendance({ params, searchParams }: Props) {
  await connection();
  const { lang } = await params;
  const user = await getAuctioneer();
  if (!user) redirect(`/${lang}/login?next=/${lang}/auctioneer/attendance`);
  if (!isLocale(lang)) notFound();
  const w = words[lang], t = text[lang], a: Record<string, string> = actions[lang];
  const date = new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Dar_es_Salaam" });
  const only = Number((await searchParams).session) || 0;
  const rows = (await attendance(user.id)).filter((p) => !only || p.sessionId === only);
  const sessions = [...new Set(rows.map((p) => p.sessionId))];
  const cards: [string, React.ReactNode][] = [
    [w.attendances, rows.length],
    [w.people, new Set(rows.map((p) => p.userId)).size],
    [w.sessions, sessions.length],
    [w.average, duration(rows.length ? Math.round(rows.reduce((sum, p) => sum + p.seconds, 0) / rows.length) : 0)],
  ];

  return (
    <div className="erp-page">
      <p className="text-sm text-muted">{w.hint}</p>
      {only > 0 && <Link href={`/${lang}/auctioneer/attendance`} className="nav-link">{w.all}</Link>}

      <div className="erp-cards">
        {cards.map(([label, value]) => (
          <div key={label} className="erp-card">
            <span className="erp-card-title">{label}</span>
            <span className="erp-card-count">{value}</span>
          </div>
        ))}
      </div>

      {!rows.length && <div className="erp-empty"><p>{a.none}</p></div>}
      {sessions.map((id) => {
        const people = rows.filter((p) => p.sessionId === id);
        const { title, start } = people[0];
        return (
          <section key={id} className="grid gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="break-words font-semibold">
                {title} <span className="text-sm font-normal text-muted">{start ? date.format(start) : "—"} · {people.length}</span>
              </h2>
              <Link href={`/${lang}/auctioneer/report/${id}`} className="nav-link">{w.report}</Link>
            </div>
            <div className="max-h-[32rem] overflow-auto rounded-lg border border-border bg-background">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-surface">
                  <tr>{["#", t.name, w.joined, w.seen, w.time].map((h) => <th key={h} className="whitespace-nowrap px-3 py-2">{h}</th>)}</tr>
                </thead>
                <tbody>
                  {people.map((p, i) => (
                    <tr key={p.userId} className="border-t border-border">
                      <td className="px-3 py-2">{i + 1}</td>
                      <td className="px-3 py-2">{p.name}</td>
                      <td className="whitespace-nowrap px-3 py-2">{date.format(p.joined)}</td>
                      <td className="whitespace-nowrap px-3 py-2">{date.format(p.seen)}</td>
                      <td className="px-3 py-2 tabular-nums">{duration(p.seconds)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </div>
  );
}

export default function AttendancePage({ params, searchParams }: PageProps<"/[lang]/auctioneer/attendance">) {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-xl bg-background" />}>
      <Attendance params={params} searchParams={searchParams} />
    </Suspense>
  );
}
