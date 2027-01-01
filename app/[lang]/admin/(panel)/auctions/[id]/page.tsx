import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { loading } from "@/components/admin/ui";
import { RemoveLot } from "@/components/auctioneer/lot-actions";
import { requireAdmin } from "@/lib/admin";
import { getAdminAuction, lotHasBids, lotStates } from "@/lib/admin-auctions";
import { adminLocked } from "@/lib/auctions";
import { getDictionary } from "@/lib/i18n";
import { listLots } from "@/lib/lots";
import { listAuctionMedia, listLotMedia, type Media } from "@/lib/media";

// Read-only photos and videos.
function Files({ items }: { items: Media[] }) {
  if (!items.length) return <p className="text-sm text-muted">No images or media.</p>;
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {items.map((m) => (
        <li key={m.id} className="overflow-hidden rounded-xl border border-border bg-surface">
          {m.mime.startsWith("video/") ? (
            <video src={`/api/media/${m.id}`} controls preload="metadata" className="aspect-square w-full object-cover" />
          ) : (
            <a href={`/api/media/${m.id}`} target="_blank" rel="noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/media/${m.id}`} alt="" className="aspect-square w-full object-cover" />
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}

async function Preview({ params }: { params: PageProps<"/[lang]/admin/auctions/[id]">["params"] }) {
  const { lang, id } = await params;
  const admin = await requireAdmin(lang, `/auctions/${id}`);
  // getAdminAuction also finds cancelled auctions, so their history stays visible.
  const auction = /^\d+$/.test(id) ? await getAdminAuction(Number(id)) : null;
  if (!auction) notFound();

  const t = getDictionary(lang).lots;
  const base = `/${lang}/admin/auctions`;
  const locked = auction.state === "cancelled" || (await adminLocked(auction.id, admin.id));
  const [lots, gallery, states] = await Promise.all([
    listLots(auction.id, lang), listAuctionMedia(auction.id), lotStates(auction.id),
  ]);
  const details = await Promise.all(lots.map(async (lot) => {
    const [media, hasBids] = await Promise.all([listLotMedia(lot.id), lotHasBids(lot.id)]);
    return { ...lot, media, hasBids };
  }));
  const date = new Intl.DateTimeFormat(lang, { dateStyle: "full", timeStyle: "short", timeZone: "Africa/Dar_es_Salaam" });
  const money = new Intl.NumberFormat(lang, { style: "currency", currency: "TZS", maximumFractionDigits: 0 });
  const outline = "rounded-lg border border-border bg-background px-4 py-2 font-semibold hover:border-primary";
  const facts: [string, string][] = [
    ["Assigned auctioneer", auction.ownerRole === "auctioneer" ? auction.owner : `${auction.owner} (${auction.ownerRole})`],
    ["Location", auction.location],
    ["Scheduled", date.format(auction.startsAt)],
    ["Status", auction.state],
    ["Created", date.format(auction.createdAt)],
    ["Lots", String(lots.length)],
  ];

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-6">
      <Link href={base} className="nav-link">Back to auctions</Link>
      <article className="overflow-hidden rounded-2xl border border-border bg-background">
        {auction.bannerId ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/api/media/${auction.bannerId}`} alt="" className="aspect-[16/6] w-full object-cover" />
        ) : <p className="bg-surface p-8 text-center text-muted">No promotional banner yet.</p>}
        <div className="grid gap-4 p-5">
          <h1 className="break-words font-display text-3xl">{auction.title}</h1>
          <dl className="grid gap-3 sm:grid-cols-3">
            {facts.map(([name, value]) => (
              <div key={name}>
                <dt className="text-sm text-muted">{name}</dt>
                <dd className={`break-words font-semibold ${name === "Status" ? "capitalize" : ""}`}>{value}</dd>
              </div>
            ))}
          </dl>
          <p className="whitespace-pre-line break-words">{auction.description}</p>
          {!locked && <Link href={`${base}/${auction.id}/edit`} className={`${outline} justify-self-start`}>Edit auction</Link>}
          {locked && <p className="text-sm text-muted">This auction is cancelled, live or completed, so it is read only.</p>}
        </div>
      </article>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-2xl">Auction lots</h2>
        {!locked && <Link href={`${base}/${auction.id}/lots/new`} className="btn">{t.add}</Link>}
      </div>
      {!details.length && <p className="rounded-2xl border border-dashed border-border p-8 text-center text-muted">{t.empty}</p>}
      {details.map((lot, index) => (
        <article key={lot.id} className="grid gap-3 rounded-2xl border border-border bg-background p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <h3 className="break-words text-lg font-semibold">Lot {index + 1}: {lot.name}</h3>
            {!locked && (
              <div className="flex items-center gap-2">
                <Link href={`${base}/${auction.id}/lots/${lot.id}`} className={outline}>{t.edit}</Link>
                {!lot.hasBids && <RemoveLot auctionId={auction.id} lotId={lot.id} t={t} />}
              </div>
            )}
          </div>
          <p className="text-sm text-muted">
            {lot.category}. Starting price {money.format(lot.startingPrice)}. Bid increment {money.format(lot.bidIncrement)}.
            {" "}Status: {states.get(lot.id) ?? "not yet offered"}{lot.hasBids ? " (has bidding history)" : ""}.
          </p>
          <p className="whitespace-pre-line break-words">{lot.description}</p>
          {lot.specifications && (
            <div>
              <h4 className="font-semibold">Specifications</h4>
              <p className="whitespace-pre-line break-words">{lot.specifications}</p>
            </div>
          )}
          <Files items={lot.media} />
        </article>
      ))}

      {gallery.length > 0 && (
        <>
          <h2 className="font-display text-2xl">{t.otherMedia}</h2>
          <Files items={gallery} />
        </>
      )}
    </div>
  );
}

export default function AdminAuctionPage({ params }: PageProps<"/[lang]/admin/auctions/[id]">) {
  return (
    <Suspense fallback={loading}>
      <Preview params={params} />
    </Suspense>
  );
}
