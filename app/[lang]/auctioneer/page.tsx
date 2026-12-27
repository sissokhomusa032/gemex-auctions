import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Bars, Panel, Stat } from "@/components/auctioneer/widgets";
import { getAuctioneer } from "@/lib/auctions";
import { getOverview } from "@/lib/dashboard";
import { getDictionary } from "@/lib/i18n";

async function Overview({ params }: { params: PageProps<"/[lang]/auctioneer">["params"] }) {
  await connection();
  const { lang } = await params;
  const user = await getAuctioneer();
  if (!user) redirect(`/${lang}/login?next=/${lang}/auctioneer`);

  const data = await getOverview(user.id);
  const d = getDictionary(lang);
  const t = d.dashboard;
  const date = new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Dar_es_Salaam" });
  const list = (items: typeof data.schedule) =>
    items.length === 0 ? <p className="text-muted">{t.empty}</p> : (
      <ul className="divide-y divide-border">
        {items.map((a) => (
          <li key={a.id}>
            <Link href={`/${lang}/auctioneer/${a.id}`} className="flex flex-wrap justify-between gap-2 py-3 hover:text-primary-strong">
              <span className="min-w-0 break-words font-semibold">{a.title}</span>
              <span className="text-sm text-muted">{date.format(a.startsAt)}</span>
            </Link>
          </li>
        ))}
      </ul>
    );
  const pending = <p className="text-muted">{t.pending}</p>;

  return (
    <div className="mx-auto grid max-w-6xl gap-4">
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-5">
        <Stat label={t.total} value={data.total} />
        <Stat label={t.upcoming} value={data.upcoming} />
        <Stat label={t.live} value={null} note={t.pending} />
        <Stat label={t.attendees} value={null} note={t.pending} />
        <Stat label={t.gems} value={data.lots} />
      </div>
      <div className="flex flex-wrap gap-3">
        <Link href={`/${lang}/auctioneer/auctions?new=1`} className="btn">{d.auctioneer.create}</Link>
        <Link href={`/${lang}/auctioneer/auctions`} className="rounded-lg border border-border bg-background px-6 py-3 font-semibold">{t.auctions}</Link>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title={t.schedule}>{list(data.schedule)}</Panel>
        <Panel title={t.live}>{pending}</Panel>
        <Panel title={t.activity}><Bars data={data.months} empty={t.empty} /></Panel>
        <Panel title={t.status}>
          <Bars empty={t.empty} data={[{ label: t.draft, value: data.draft }, { label: t.upcoming, value: data.upcoming }, { label: t.past, value: data.past }]} />
        </Panel>
        <Panel title={t.recent}>{list(data.recent)}</Panel>
        <Panel title={t.attendees}>{pending}</Panel>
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
