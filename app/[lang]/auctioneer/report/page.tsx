import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getAuctioneer } from "@/lib/auctions";
import { isLocale } from "@/lib/i18n";
import { reportSessions } from "@/lib/report";
import actions from "@/locales/report-actions.json";

async function Sessions({ params }: { params: Promise<{ lang: string }> }) {
  await connection();
  const { lang } = await params;
  const user = await getAuctioneer();
  if (!user) redirect(`/${lang}/login?next=/${lang}/auctioneer/report`);
  if (!isLocale(lang)) notFound();
  const a: Record<string, string> = actions[lang];
  const date = new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Dar_es_Salaam" });
  const sessions = await reportSessions(user.id);
  if (!sessions.length) return <p className="text-muted">{a.none}</p>;

  return (
    <ul className="grid gap-2">
      {sessions.map((s) => (
        <li key={s.id}>
          <Link href={`/${lang}/auctioneer/report/${s.id}`} className="flex flex-wrap justify-between gap-2 rounded-lg border border-border bg-background p-4 hover:border-primary">
            <span className="font-semibold">{s.title}</span>
            <span className="text-sm text-muted">{s.start ? date.format(s.start) : "—"} · {a[s.status] ?? s.status}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function ReportsPage({ params }: PageProps<"/[lang]/auctioneer/report">) {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-xl bg-background" />}>
      <Sessions params={params} />
    </Suspense>
  );
}
