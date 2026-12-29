import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { AuctioneerRoom } from "@/components/live/auctioneer-room";
import { Ranking } from "@/components/live/ranking";
import { getAuctioneer } from "@/lib/auctions";
import { getDictionary } from "@/lib/i18n";
import { getSession } from "@/lib/live";
import { listLots } from "@/lib/lots";
import { listLotMedia } from "@/lib/media";
import { getPublic } from "@/lib/public";
import { auctionCategory } from "@/lib/room";
import { presenterStage } from "@/lib/stage";

async function Studio({ params }: { params: Promise<{ lang: string; id: string }> }) {
  await connection();
  const { lang, id } = await params;
  const user = await getAuctioneer();
  if (!user) redirect(`/${lang}/login?next=/${lang}/auctioneer/live/${id}`);
  const session = Number.isSafeInteger(Number(id)) ? await getSession(Number(id), user.id) : null;
  if (!session) notFound();
  const stage = await presenterStage(session.id, user.id);
  if (!stage) notFound();
  const auction = await getPublic(stage.auctionId, user.id);
  if (!auction) notFound();
  const [lots, category] = await Promise.all([listLots(auction.id, lang), auctionCategory(auction.id, lang)]);
  const full = await Promise.all(lots.map(async (lot, index) => ({
    ...lot, source: "lot" as const, number: String(index + 1).padStart(3, "0"), media: await listLotMedia(lot.id),
  })));
  const d = getDictionary(lang);
  const date = new Intl.DateTimeFormat(lang, { dateStyle: "full", timeStyle: "short", timeZone: "Africa/Dar_es_Salaam" });

  return (
    <>
      <AuctioneerRoom sessionId={session.id} auctionId={auction.id} lang={lang} initial={session.status} lots={full}
        auction={{ title: auction.title, location: auction.location, description: auction.description, date: date.format(auction.startsAt), category, bannerId: auction.bannerId, published: auction.published }}
        t={d.studio} r={d.room} labels={d.lots} />
      <Ranking auctionId={auction.id} lang={lang} />
      <Link href={`/${lang}/auctioneer/auctions`} className="nav-link mt-8 inline-block">{d.studio.back}</Link>
    </>
  );
}

export default function LivePage({ params }: PageProps<"/[lang]/auctioneer/live/[id]">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-background" />}>
      <Studio params={params} />
    </Suspense>
  );
}
