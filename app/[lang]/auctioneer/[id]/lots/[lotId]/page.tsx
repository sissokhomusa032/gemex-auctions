import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { LotForm } from "@/components/auctioneer/lot-form";
import { MediaGrid } from "@/components/auctioneer/media-grid";
import { getAuction, getAuctioneer } from "@/lib/auctions";
import { getDictionary } from "@/lib/i18n";
import { getLot, listCategories } from "@/lib/lots";
import { listLotMedia } from "@/lib/media";

type Params = PageProps<"/[lang]/auctioneer/[id]/lots/[lotId]">["params"];

async function Editor({ params }: { params: Params }) {
  await connection();
  const { lang, id, lotId } = await params;
  const t = getDictionary(lang).lots;
  const user = await getAuctioneer();
  if (!user) redirect(`/${lang}/login?next=/${lang}/auctioneer/${id}`);
  const auction = /^\d+$/.test(id) ? await getAuction(Number(id), user.id) : null;
  if (!auction) notFound();

  const isNew = lotId === "new";
  const lot = !isNew && /^\d+$/.test(lotId) ? await getLot(auction.id, Number(lotId), lang) : null;
  if (!isNew && !lot) notFound();
  const [categories, media] = await Promise.all([listCategories(lang), lot ? listLotMedia(lot.id) : []]);

  const initial = {
    name: lot?.name ?? "", categoryId: lot?.categoryId ?? 0, description: lot?.description ?? "",
    specifications: lot?.specifications ?? "",
    startingPrice: String(lot?.startingPrice ?? ""), bidIncrement: String(lot?.bidIncrement ?? ""),
  };

  return (
    <>
      <Link href={`/${lang}/auctioneer/${id}`} className="nav-link">{t.back}</Link>
      <h1 className="mt-4 font-display text-3xl">{isNew ? t.add : t.edit}</h1>
      <p className="mb-6 break-words text-muted">{auction.title}</p>
      {media.length > 0 && (
        <div className="mb-8">
          <h2 className="font-display text-xl">{t.images}</h2>
          <MediaGrid items={media} sortable t={t} />
        </div>
      )}
      <LotForm key={`${id}-${lotId}`} lang={lang} auctionId={auction.id} id={lot?.id ?? 0} initial={initial} categories={categories} t={t} />
    </>
  );
}

export default function LotPage({ params }: PageProps<"/[lang]/auctioneer/[id]/lots/[lotId]">) {
  return (
    <section className="mx-auto max-w-2xl">
      <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-background" />}>
        <Editor params={params} />
      </Suspense>
    </section>
  );
}
