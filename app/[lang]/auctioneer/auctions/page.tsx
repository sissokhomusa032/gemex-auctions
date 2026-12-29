import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { AuctionTable } from "@/components/auctioneer/auction-table";
import { getAuctioneer, listAuctions } from "@/lib/auctions";
import { getDictionary } from "@/lib/i18n";
import { getUser } from "@/lib/session";

async function Auctions({ lang }: { lang: string }) {
  await connection();
  if (!(await getUser())) redirect(`/${lang}/login?next=/${lang}/auctioneer/auctions`);
  const user = await getAuctioneer();
  if (!user) notFound();

  const d = getDictionary(lang);
  const date = new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Dar_es_Salaam" });
  const rows = (await listAuctions(user.id)).map((a) => ({
    id: a.id, title: a.title, description: a.description, location: a.location,
    date: date.format(a.startsAt), published: a.published, lots: a.lots, bannerId: a.bannerId, closed: a.closed,
  }));

  // The dashboard header already shows the page name.
  return <AuctionTable lang={lang} userId={user.id} rows={rows} t={d.table} a={d.auctioneer} />;
}

export default async function AuctioneerPage({ params }: PageProps<"/[lang]/auctioneer/auctions">) {
  const { lang } = await params;
  return (
    <section>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-xl bg-background" />}>
        <Auctions lang={lang} />
      </Suspense>
    </section>
  );
}
