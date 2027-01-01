import { Suspense } from "react";
import { AuctionList } from "@/components/admin/auction-list";
import { Notice, eastAfricaDate, loading } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin";
import {
  DEFAULT_PAGE_SIZE, PAGE_SIZES, STATES, countStates, listAdminAuctions, listAuctioneers, listFilterOptions,
} from "@/lib/admin-auctions";
import { getDictionary } from "@/lib/i18n";

type Search = Promise<Record<string, string | string[] | undefined>>;

async function Auctions({ params, searchParams }: { params: Promise<{ lang: string }>; searchParams: Search }) {
  const { lang } = await params;
  await requireAdmin(lang, "/auctions");
  const query = await searchParams;
  const text = (name: string) => (typeof query[name] === "string" ? (query[name] as string).slice(0, 150).trim() : "");
  const number = (name: string) => { const n = Number(text(name)); return Number.isSafeInteger(n) && n > 0 ? n : 0; };
  const one = (name: string, allowed: readonly string[]) => (allowed.includes(text(name)) ? text(name) : "");
  // A day that does not exist, such as 30 February, is ignored too.
  const date = (name: string) => {
    const value = text(name);
    const utc = new Date(`${value}T00:00:00Z`);
    return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(utc.getTime()) && utc.toISOString().slice(0, 10) === value ? value : "";
  };

  const [counts, people, options] = await Promise.all([countStates(), listAuctioneers(), listFilterOptions()]);
  // Values that are not valid choices are ignored, so the controls always show what is really applied.
  const filters = {
    q: text("q"),
    owner: people.some((p) => p.id === number("owner")) ? number("owner") : 0,
    status: one("status", STATES),
    from: date("from"), to: date("to"), location: text("location"),
    category: options.categories.some((c) => c.id === number("category")) ? number("category") : 0,
    lots: one("lots", ["with", "without"]),
    banner: one("banner", ["with", "without"]),
    sort: one("sort", ["oldest", "created", "title"]),
    page: number("page") || 1,
    size: PAGE_SIZES.includes(number("size")) ? number("size") : DEFAULT_PAGE_SIZE,
  };
  const list = await listAdminAuctions(filters);
  const rows = list.rows.map((r) => ({
    id: r.id, title: r.title, owner: r.ownerRole === "auctioneer" ? r.owner : `${r.owner} (${r.ownerRole})`, location: r.location,
    date: eastAfricaDate.format(r.startsAt),
    lots: r.lots, state: r.state, bannerId: r.bannerId, roomOpen: r.roomOpen,
  }));

  return (
    <div className="grid gap-4">
      <Notice message={query.message} />
      <AuctionList lang={lang} rows={rows} people={people} options={options} filters={{ ...filters, page: list.page }}
        total={list.total} sizes={PAGE_SIZES} defaultSize={DEFAULT_PAGE_SIZE} counts={counts} a={getDictionary(lang).auctioneer} />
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
