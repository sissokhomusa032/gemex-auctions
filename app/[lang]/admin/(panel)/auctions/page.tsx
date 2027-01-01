import { Suspense } from "react";
import { AuctionList } from "@/components/admin/auction-list";
import { Notice, eastAfricaDate, loading } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin";
import { PAGE_SIZE, countStates, listAdminAuctions, listAuctioneers } from "@/lib/admin-auctions";
import { getDictionary } from "@/lib/i18n";

type Search = Promise<Record<string, string | string[] | undefined>>;

async function Auctions({ params, searchParams }: { params: Promise<{ lang: string }>; searchParams: Search }) {
  const { lang } = await params;
  await requireAdmin(lang, "/auctions");
  const query = await searchParams;
  const text = (name: string) => (typeof query[name] === "string" ? (query[name] as string).slice(0, 150) : "");
  const number = (name: string) => { const n = Number(text(name)); return Number.isSafeInteger(n) && n > 0 ? n : 0; };
  const filters = {
    q: text("q").trim(), owner: number("owner"), status: text("status"), from: text("from"), to: text("to"),
    sort: text("sort"), page: number("page") || 1,
  };
  const [list, counts, people] = await Promise.all([listAdminAuctions(filters), countStates(), listAuctioneers()]);
  const rows = list.rows.map((r) => ({
    id: r.id, title: r.title, owner: r.ownerRole === "auctioneer" ? r.owner : `${r.owner} (${r.ownerRole})`, location: r.location,
    date: eastAfricaDate.format(r.startsAt), created: eastAfricaDate.format(r.createdAt),
    lots: r.lots, state: r.state, bannerId: r.bannerId, roomOpen: r.roomOpen,
  }));

  return (
    <div className="grid gap-4">
      <Notice message={query.message} />
      <AuctionList lang={lang} rows={rows} people={people} filters={{ ...filters, page: list.page }} total={list.total}
        pageSize={PAGE_SIZE} counts={counts} a={getDictionary(lang).auctioneer} />
    </div>
  );
}

export default function AdminAuctionsPage({ params, searchParams }: PageProps<"/[lang]/admin/auctions">) {
  return (
    <Suspense fallback={loading}>
      <Auctions params={params} searchParams={searchParams} />
    </Suspense>
  );
}
