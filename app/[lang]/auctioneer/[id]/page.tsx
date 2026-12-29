import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { openLive } from "@/app/[lang]/auctioneer/live/actions";
import { PublishButton, RemoveLot } from "@/components/auctioneer/lot-actions";
import { MediaGrid } from "@/components/auctioneer/media-grid";
import { Countdown } from "@/components/auctions/countdown";
import { Icon } from "@/components/ui/icons";
import { getAuction, getAuctioneer } from "@/lib/auctions";
import { getDictionary } from "@/lib/i18n";
import { listLots } from "@/lib/lots";
import { listAuctionMedia } from "@/lib/media";
import { endOfDay } from "@/lib/public";

// A number shows the auction and its lots.
async function Manage({ params }: { params: PageProps<"/[lang]/auctioneer/[id]">["params"] }) {
  await connection();
  const { lang, id } = await params;
  const d = getDictionary(lang);
  const a = d.auctioneer;
  const t = d.lots;
  const user = await getAuctioneer();
  if (!user) redirect(`/${lang}/login?next=/${lang}/auctioneer/${id}`);
  const back = <Link href={`/${lang}/auctioneer/auctions`} className="nav-link">{a.back}</Link>;

  // Creating happens in a popup on My Auctions; there is no separate page for it.
  if (id === "new") redirect(`/${lang}/auctioneer/auctions?new=1`);

  const auction = /^\d+$/.test(id) ? await getAuction(Number(id), user.id) : null;
  if (!auction) notFound();
  const [lots, media] = await Promise.all([listLots(auction.id, lang), listAuctionMedia(auction.id)]);
  const date = new Intl.DateTimeFormat(lang, { dateStyle: "full", timeStyle: "short", timeZone: "Africa/Dar_es_Salaam" });
  const money = new Intl.NumberFormat(lang, { style: "currency", currency: "TZS", maximumFractionDigits: 0 });
  const addLot = <Link href={`/${lang}/auctioneer/${auction.id}/lots/new`} className="btn">{t.add}</Link>;
  const outline = "rounded-lg border border-border bg-background px-5 py-3 font-semibold hover:border-primary";
  const iconLink = "rounded-md border border-border p-2 hover:border-primary";

  return (
    <>
      {back}
      <div className="mt-4 overflow-hidden rounded-2xl border border-border bg-background">
        {auction.bannerId ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/api/media/${auction.bannerId}`} alt="" className="aspect-[16/6] w-full object-cover" />
        ) : (
          <p className="bg-surface p-8 text-center text-muted">{a.bannerRequired}</p>
        )}
        <div className="space-y-2 p-5">
          <h1 className="break-words font-display text-3xl">{auction.title}</h1>
          <p className="text-muted">{date.format(auction.startsAt)} · {auction.location}</p>
          <p className={`text-sm font-semibold ${auction.published && !auction.closed ? "" : "text-danger"}`}>{auction.closed ? (lang === "sw" ? "Umefungwa" : lang === "zh" ? "已结束" : "Closed") : auction.published ? a.published : a.draft} · {t.count}: {lots.length}</p>
          <Countdown start={auction.startsAt.getTime()} end={endOfDay(auction.startsAt).getTime()} t={d.public} />
          <p className="whitespace-pre-line break-words">{auction.description}</p>
          <div className="flex flex-wrap items-start gap-3 pt-2">
            <Link href={`/${lang}/auctions/${auction.id}`} className={outline}>{t.preview}</Link>
            <Link href={`/${lang}/auctioneer/${auction.id}/edit`} className={outline}>{a.edit}</Link>
            <PublishButton auctionId={auction.id} published={auction.published} t={t} />
            {auction.published && !auction.closed && (
              <form action={async () => {
                "use server";
                const session = await openLive(auction.id);
                if (session) redirect(`/${lang}/auctioneer/live/${session}`);
              }}>
                <button type="submit" className="btn">{d.table.goLive}</button>
              </form>
            )}
          </div>
        </div>
      </div>

      <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-2xl">{t.title}</h2>
        {addLot}
      </div>
      {lots.length === 0 ? (
        <div className="mt-4 grid justify-items-center gap-4 rounded-2xl border border-dashed border-border bg-background px-6 py-12 text-center">
          <Icon name="auctions" className="size-10 text-primary-strong" />
          <p className="text-muted">{t.empty}</p>
          {addLot}
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-xl border border-border bg-background">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead className="bg-surface text-xs uppercase tracking-wider text-muted">
              <tr>{[t.images, t.name, t.category, t.startingPrice, d.table.actions].map((h) => <th key={h} className="px-3 py-3">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-border">
              {lots.map((lot) => (
                <tr key={lot.id}>
                  <td className="px-3 py-2">
                    {lot.imageId ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={`/api/media/${lot.imageId}`} alt="" className="size-16 rounded-lg object-cover" />
                    ) : <span className="text-xs text-danger">{t.noImage}</span>}
                  </td>
                  <td className="max-w-56 break-words px-3 py-2 font-semibold">{lot.name}</td>
                  <td className="px-3 py-2">{lot.category}</td>
                  <td className="whitespace-nowrap px-3 py-2">{money.format(lot.startingPrice)}</td>
                  <td className="px-3 py-2">
                    <div className="flex gap-1">
                      <Link href={`/${lang}/auctions/${auction.id}/lots/${lot.id}`} className={iconLink} title={t.view} aria-label={t.view}><Icon name="view" className="size-4" /></Link>
                      <Link href={`/${lang}/auctioneer/${auction.id}/lots/${lot.id}`} className={iconLink} title={t.edit} aria-label={t.edit}><Icon name="edit" className="size-4" /></Link>
                      <RemoveLot auctionId={auction.id} lotId={lot.id} t={t} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {media.length > 0 && (
        <>
          <h2 className="mt-10 font-display text-2xl">{t.otherMedia}</h2>
          <MediaGrid items={media} sortable={false} t={t} />
        </>
      )}
    </>
  );
}

export default function AuctionPage({ params }: PageProps<"/[lang]/auctioneer/[id]">) {
  return (
    <section className="mx-auto max-w-5xl">
      <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-background" />}>
        <Manage params={params} />
      </Suspense>
    </section>
  );
}
