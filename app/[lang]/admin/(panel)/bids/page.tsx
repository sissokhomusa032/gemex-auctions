import { Suspense } from "react";
import { BidDetailPage } from "@/components/admin/bid-detail";
import { BidManagement } from "@/components/admin/bid-management";
import { loading } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin";
import {
  DEFAULT_PAGE_SIZE, PAGE_SIZES, bidDetail, bidFilterOptions, bidIndicators, bidSummary,
  changeMark, listBids, liveRounds, parseBidFilters,
} from "@/lib/admin-bids";

type Search = Promise<Record<string, string | string[] | undefined>>;

async function Bids({ params, searchParams }: { params: Promise<{ lang: string }>; searchParams: Search }) {
  const { lang } = await params;
  await requireAdmin(lang, "/bids");
  const query = await searchParams;
  const get = (name: string) => (typeof query[name] === "string" ? query[name] as string : "");
  const filters = parseBidFilters(get);
  const detail = get("detail").slice(0, 40);

  // One bid has its own page; the list filters stay in the URL so the way back keeps them.
  if (detail) {
    const back = new URLSearchParams(Object.keys(query)
      .filter((name) => name !== "detail" && get(name))
      .map((name) => [name, get(name)])).toString();
    const [selected, mark] = await Promise.all([bidDetail(detail), changeMark()]);
    return <BidDetailPage detail={selected} reference={detail} base={`/${lang}/admin/bids`} back={back} mark={mark} />;
  }

  const [list, summary, live, indicators, options, mark] = await Promise.all([
    listBids(filters), bidSummary(), liveRounds(), bidIndicators(),
    bidFilterOptions(filters.auction, filters.lot), changeMark(),
  ]);

  return (
    <BidManagement lang={lang} rows={list.rows} total={list.total}
      filters={{ ...filters, page: list.page }} options={options}
      summary={summary} live={live} indicators={indicators}
      sizes={PAGE_SIZES} defaultSize={DEFAULT_PAGE_SIZE} mark={mark} />
  );
}

export default function AdminBidsPage({ params, searchParams }: { params: Promise<{ lang: string }>; searchParams: Search }) {
  return (
    <Suspense fallback={loading}>
      <Bids params={params} searchParams={searchParams} />
    </Suspense>
  );
}
