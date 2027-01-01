import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { loading } from "@/components/admin/ui";
import { LotForm } from "@/components/auctioneer/lot-form";
import { MediaGrid } from "@/components/auctioneer/media-grid";
import { requireAdmin } from "@/lib/admin";
import { lotHasBids } from "@/lib/admin-auctions";
import { adminLocked, getAuction } from "@/lib/auctions";
import { getDictionary } from "@/lib/i18n";
import { getLot, listCategories } from "@/lib/lots";
import { listLotMedia } from "@/lib/media";

type Params = PageProps<"/[lang]/admin/auctions/[id]/lots/[lotId]">["params"];

async function Editor({ params }: { params: Params }) {
  const { lang, id, lotId } = await params;
  const admin = await requireAdmin(lang, `/auctions/${id}/lots/${lotId}`);
  const t = getDictionary(lang).lots;
  // getAuction skips cancelled auctions, so their lots cannot be changed.
  const auction = /^\d+$/.test(id) ? await getAuction(Number(id), admin.id) : null;
  if (!auction) notFound();
  const back = `/${lang}/admin/auctions/${auction.id}`;
  if (await adminLocked(auction.id, admin.id)) redirect(back);

  const isNew = lotId === "new";
  // getLot matches the auction too, so a lot of another auction is never opened here.
  const lot = !isNew && /^\d+$/.test(lotId) ? await getLot(auction.id, Number(lotId), lang) : null;
  if (!isNew && !lot) notFound();
  const [categories, media, priceLocked] = await Promise.all([
    listCategories(lang), lot ? listLotMedia(lot.id) : [], lot ? lotHasBids(lot.id) : false,
  ]);

  const initial = {
    name: lot?.name ?? "", categoryId: lot?.categoryId ?? 0, description: lot?.description ?? "",
    specifications: lot?.specifications ?? "",
    startingPrice: String(lot?.startingPrice ?? ""), bidIncrement: String(lot?.bidIncrement ?? ""),
  };

  return (
    <div className="mx-auto w-full max-w-2xl">
      <Link href={back} className="nav-link">{t.back}</Link>
      <h1 className="mt-4 font-display text-3xl">{isNew ? t.add : t.edit}</h1>
      <p className="mb-6 break-words text-muted">{auction.title}</p>
      {priceLocked && <p className="mb-4 text-sm text-muted">This lot has bids, so its prices cannot change.</p>}
      {media.length > 0 && (
        <div className="mb-8">
          <h2 className="font-display text-xl">{t.images}</h2>
          <MediaGrid items={media} sortable t={t} />
        </div>
      )}
      <LotForm key={`${id}-${lotId}`} lang={lang} auctionId={auction.id} id={lot?.id ?? 0} initial={initial}
        categories={categories} t={t} back={back} priceLocked={priceLocked} />
    </div>
  );
}

export default function AdminLotPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={loading}>
      <Editor params={params} />
    </Suspense>
  );
}
