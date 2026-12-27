import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { AuctionForm } from "@/components/auctioneer/auction-form";
import { getAuction, getAuctioneer } from "@/lib/auctions";
import { getDictionary } from "@/lib/i18n";

async function Editor({ params }: { params: PageProps<"/[lang]/auctioneer/[id]/edit">["params"] }) {
  await connection();
  const { lang, id } = await params;
  const t = getDictionary(lang).auctioneer;
  const user = await getAuctioneer();
  if (!user) redirect(`/${lang}/login?next=/${lang}/auctioneer/${id}/edit`);
  const auction = /^\d+$/.test(id) ? await getAuction(Number(id), user.id) : null;
  if (!auction) notFound();

  // Shift by 3 hours so the text shows East Africa Time.
  const local = new Date(auction.startsAt.getTime() + 3 * 3600_000).toISOString();
  const initial = {
    title: auction.title, description: auction.description, location: auction.location,
    date: local.slice(0, 10), time: local.slice(11, 16),
  };

  return (
    <>
      <Link href={`/${lang}/auctioneer/${id}`} className="nav-link">{getDictionary(lang).lots.back}</Link>
      <h1 className="mb-6 mt-4 font-display text-3xl">{t.edit}</h1>
      <AuctionForm key={id} lang={lang} id={auction.id} bannerId={auction.bannerId} initial={initial} t={t} />
    </>
  );
}

export default function EditAuctionPage({ params }: PageProps<"/[lang]/auctioneer/[id]/edit">) {
  return (
    <section className="mx-auto max-w-2xl">
      <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-background" />}>
        <Editor params={params} />
      </Suspense>
    </section>
  );
}
