import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Gallery } from "@/components/auctions/gallery";
import { Specs } from "@/components/auctions/specs";
import { getDictionary } from "@/lib/i18n";
import { getLot } from "@/lib/lots";
import { listLotMedia } from "@/lib/media";
import { getPublic } from "@/lib/public";
import { getUser } from "@/lib/session";

async function Details({ params }: { params: PageProps<"/[lang]/auctions/[id]/lots/[lotId]">["params"] }) {
  await connection();
  const { lang, id, lotId } = await params;
  if (!/^\d+$/.test(id) || !/^\d+$/.test(lotId)) notFound();
  const auction = await getPublic(Number(id), (await getUser())?.id);
  const lot = auction && (await getLot(auction.id, Number(lotId), lang));
  if (!auction || !lot) notFound();

  const d = getDictionary(lang);
  const t = d.lots;
  // The main photo comes first.
  const media = (await listLotMedia(lot.id)).sort((a, b) => Number(b.id === lot.imageId) - Number(a.id === lot.imageId));
  const money = new Intl.NumberFormat(lang, { style: "currency", currency: "TZS", maximumFractionDigits: 0 });

  return (
    <>
      <Link href={`/${lang}/auctions/${auction.id}`} className="nav-link break-words">← {auction.title}</Link>
      {!auction.published && <p className="mt-4 rounded-lg bg-surface px-4 py-3 font-semibold text-danger">{t.draftPreview}</p>}
      <p className="mt-6 text-xs font-bold uppercase tracking-wider text-muted">{lot.category}</p>
      <h1 className="break-words font-display text-4xl">{lot.name}</h1>
      <Gallery items={media} title={lot.name} />
      <dl className="mt-8 grid gap-4 sm:grid-cols-2">
        {([[t.startingPrice, lot.startingPrice], [t.bidIncrement, lot.bidIncrement]] as const).map(([label, value]) => (
          <div key={label} className="rounded-xl bg-surface p-4">
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="font-display text-2xl text-primary-strong">{money.format(value)}</dd>
          </div>
        ))}
      </dl>
      <h2 className="mt-8 font-display text-2xl">{t.description}</h2>
      {lot.description.split(/\n+/).filter(Boolean).map((paragraph, index) => (
        <p key={index} className="mt-3 break-words">{paragraph}</p>
      ))}
      <Specs text={lot.specifications} title={t.details} />
    </>
  );
}

export default function LotDetailsPage({ params }: PageProps<"/[lang]/auctions/[id]/lots/[lotId]">) {
  return (
    <section className="mx-auto max-w-4xl">
      <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-surface" />}>
        <Details params={params} />
      </Suspense>
    </section>
  );
}
