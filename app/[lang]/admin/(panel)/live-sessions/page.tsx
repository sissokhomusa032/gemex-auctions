import Link from "next/link";
import { Suspense } from "react";
import { AutoRefresh, PageSize } from "@/components/admin/live-monitor";
import { eastAfricaDate, loading } from "@/components/admin/ui";
import { Icon } from "@/components/ui/icons";
import { requireAdmin } from "@/lib/admin";
import { DEFAULT_PAGE_SIZE, PAGE_SIZES } from "@/lib/admin-auctions";
import { ongoingSessions, type OngoingList } from "@/lib/admin-live";
import { formatTzs } from "@/lib/money";
import "@/components/auctioneer/auction-table.css";
import "@/components/admin/live-sessions.css";

type Query = Promise<{ q?: string | string[]; status?: string | string[]; page?: string | string[]; size?: string | string[] }>;
const text = (v?: string | string[]) => (typeof v === "string" ? v : "");

async function Sessions({ params, searchParams }: { params: Promise<{ lang: string }>; searchParams: Query }) {
  const { lang } = await params;
  await requireAdmin(lang, "/live-sessions");
  const query = await searchParams;
  const q = text(query.q).slice(0, 100).trim();
  const rawStatus = text(query.status);
  const status = rawStatus === "live" || rawStatus === "paused" ? rawStatus : "";
  const page = Math.min(10000, Math.max(1, Math.floor(Number(text(query.page))) || 1));
  const size = PAGE_SIZES.includes(Number(text(query.size))) ? Number(text(query.size)) : DEFAULT_PAGE_SIZE;
  const { totals, rows, total, pages } = await ongoingSessions(q, status, page, size);
  const base = `/${lang}/admin/live-sessions`;
  const href = (change: { status?: string; page?: number }) =>
    `${base}?${new URLSearchParams({ q, status: change.status ?? status, page: String(change.page ?? 1), size: String(size) })}`;
  const cards = [
    ["", "Total ongoing", totals.total],
    ["live", "Live", totals.live],
    ["paused", "Paused", totals.paused],
  ] as const;

  const badge = (r: OngoingList["rows"][number]) => r.status === "live"
    ? <span className="erp-badge" style={{ color: "var(--on-primary)", background: "var(--danger)" }}>● Live</span>
    : <span className="erp-badge" style={{ color: "var(--warning)" }}>Paused</span>;
  const actions = (r: OngoingList["rows"][number]) => (
    <div className="erp-actions">
      <Link href={`${base}/${r.id}`} className="erp-icon" title="Preview" aria-label="Preview"><Icon name="view" className="size-4" /></Link>
      {r.status === "live" && <Link href={`/${lang}/auctions/${r.auction_id}?session=${r.id}`} className="erp-icon is-danger" title="Join Live" aria-label="Join Live"><Icon name="live" className="size-4" /></Link>}
    </div>
  );
  const started = (v: string | null) => (v ? eastAfricaDate.format(new Date(v)) : "—");
  const first = (page - 1) * size;

  return (
    <div className="erp-page">
      <AutoRefresh />
      <div>
        <h1 className="font-display text-2xl">Live Sessions</h1>
        <p className="text-sm text-muted">Monitor ongoing auctions across all auctioneers. This page updates automatically.</p>
      </div>

      <div className="erp-cards">
        {cards.map(([key, label, value]) => (
          <Link key={label} href={href({ status: key })} aria-current={status === key ? "true" : undefined} className={`erp-card ${status === key ? "is-active" : ""}`}>
            <span className="erp-card-title">{label}</span>
            <span className="erp-card-count">{value}</span>
          </Link>
        ))}
        <div className="erp-card live-stat">
          <span className="erp-card-title">Connected viewers</span>
          <span className="erp-card-count">{totals.viewers}</span>
        </div>
      </div>

      {/* The key resets the fields when a card or Clear changes the address. */}
      <form key={`${q}|${status}`} className="erp-bar" method="get">
        <input type="hidden" name="size" value={size} />
        <div className="erp-bar-right">
          <select name="status" defaultValue={status} aria-label="Status" className="erp-input">
            <option value="">All ongoing</option>
            <option value="live">Live</option>
            <option value="paused">Paused</option>
          </select>
          <div className="erp-search">
            <Icon name="search" className="size-4" />
            <input type="search" name="q" defaultValue={q} maxLength={100} placeholder="Auction, auctioneer or location" aria-label="Search sessions" className="erp-input" />
          </div>
          <button type="submit" className="erp-btn is-primary">Search</button>
          {(q || status) && <Link href={base} className="erp-btn">Clear</Link>}
        </div>
      </form>

      {!rows.length ? (
        <div className="erp-empty">
          <Icon name="live" className="size-10" />
          <p>{q || status ? "No ongoing sessions match these filters." : "No auctions are live right now."}</p>
        </div>
      ) : (
        <>
          <div className="erp-table-wrap is-fit">
            <table className="erp-table">
              <thead>
                <tr>
                  <th className="fit-no fit-md">#</th>
                  <th className="fit-title">Auction title</th>
                  <th className="fit-md">Auctioneer</th>
                  <th className="fit-money fit-md">Highest bid</th>
                  <th className="fit-num">Viewers</th>
                  <th className="fit-status">Status</th>
                  <th className="fit-act-2 is-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, index) => (
                  <tr key={r.id}>
                    <td className="is-narrow fit-md">{first + index + 1}</td>
                    <td><div className="erp-name" title={r.title}><Link href={`${base}/${r.id}`}>{r.title}</Link></div></td>
                    <td className="fit-md" title={r.auctioneer}>{r.auctioneer}</td>
                    <td className="fit-md tabular-nums">{formatTzs(r.highest_amount)}</td>
                    <td className="tabular-nums">{r.viewers}</td>
                    <td>{badge(r)}</td>
                    <td>{actions(r)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="erp-mobile">
            {rows.map((r) => (
              <div key={r.id} className="erp-mcard">
                <div className="erp-mcard-top">
                  <div className="erp-name"><Link href={`${base}/${r.id}`}>{r.title}</Link></div>
                  {badge(r)}
                </div>
                <p className="break-words text-muted">{r.auctioneer} · {r.location} · Started {started(r.started_at)}</p>
                <p className="break-words">{r.lot ?? "No current lot"} · {formatTzs(r.highest_amount)} · {r.bid_count} bids · {r.viewers} viewers</p>
                {actions(r)}
              </div>
            ))}
          </div>
        </>
      )}

      <div className="erp-pages">
        <div>
          {page > 1 ? <Link href={href({ page: page - 1 })} className="erp-page-btn content-center">Prev</Link> : <button type="button" className="erp-page-btn" disabled>Prev</button>}
          {Array.from({ length: pages }, (_, i) => i + 1).filter((n) => Math.abs(n - page) <= 2).map((n) => (
            <Link key={n} href={href({ page: n })} aria-current={n === page ? "page" : undefined} className="erp-page-btn content-center text-center">{n}</Link>
          ))}
          {page < pages ? <Link href={href({ page: page + 1 })} className="erp-page-btn content-center">Next</Link> : <button type="button" className="erp-page-btn" disabled>Next</button>}
        </div>
        <div className="text-muted">
          <span>Total: {total} · Page {page}/{pages}</span>
          <PageSize base={base} q={q} status={status} size={size} sizes={PAGE_SIZES} />
        </div>
      </div>
    </div>
  );
}

export default function AdminLiveSessionsPage({ params, searchParams }: { params: Promise<{ lang: string }>; searchParams: Query }) {
  return <Suspense fallback={loading}><Sessions params={params} searchParams={searchParams} /></Suspense>;
}
