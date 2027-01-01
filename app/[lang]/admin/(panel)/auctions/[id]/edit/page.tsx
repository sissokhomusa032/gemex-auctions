import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { loading } from "@/components/admin/ui";
import { AuctionForm } from "@/components/auctioneer/auction-form";
import { requireAdmin } from "@/lib/admin";
import { getAdminAuction, listAuctioneers } from "@/lib/admin-auctions";
import { adminLocked } from "@/lib/auctions";
import { getDictionary } from "@/lib/i18n";

async function Editor({ params }: { params: PageProps<"/[lang]/admin/auctions/[id]/edit">["params"] }) {
  const { lang, id } = await params;
  const admin = await requireAdmin(lang, `/auctions/${id}/edit`);
  const auction = /^\d+$/.test(id) ? await getAdminAuction(Number(id)) : null;
  if (!auction) notFound();
  const back = `/${lang}/admin/auctions/${auction.id}`;
  // Cancelled, live and completed auctions are history and are not edited.
  if (auction.state === "cancelled" || (await adminLocked(auction.id, admin.id))) redirect(back);
  const people = await listAuctioneers();

  // Shift by 3 hours so the text shows East Africa Time.
  const local = new Date(auction.startsAt.getTime() + 3 * 3600_000).toISOString();
  const initial = {
    title: auction.title, description: auction.description, location: auction.location,
    date: local.slice(0, 10), time: local.slice(11, 16),
  };

  return (
    <div className="mx-auto w-full max-w-2xl">
      <Link href={back} className="nav-link">Back to auction</Link>
      <h1 className="mb-6 mt-4 font-display text-3xl">{getDictionary(lang).auctioneer.edit}</h1>
      <AuctionForm key={id} lang={lang} id={auction.id} bannerId={auction.bannerId} initial={initial}
        t={getDictionary(lang).auctioneer} base={`/${lang}/admin/auctions`}
        assign={{ people, ownerId: auction.ownerId, current: auction.owner, locked: auction.hasSessions }} />
    </div>
  );
}

export default function AdminEditAuctionPage({ params }: PageProps<"/[lang]/admin/auctions/[id]/edit">) {
  return (
    <Suspense fallback={loading}>
      <Editor params={params} />
    </Suspense>
  );
}
