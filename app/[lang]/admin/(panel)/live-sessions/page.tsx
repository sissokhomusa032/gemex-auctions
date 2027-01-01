import Link from "next/link";
import { Suspense } from "react";
import { AutoRefresh } from "@/components/admin/live-monitor";
import { Card, eastAfricaDate, field, loading } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin";
import { ongoingSessions } from "@/lib/admin-live";
import { formatTzs } from "@/lib/money";

type Query = Promise<{ q?: string | string[]; status?: string | string[]; page?: string | string[] }>;
const text = (v?: string | string[]) => (typeof v === "string" ? v : "");

async function Sessions({ params, searchParams }: { params: Promise<{ lang: string }>; searchParams: Query }) {
  const { lang } = await params;
  await requireAdmin(lang, "/live-sessions");
  const query = await searchParams;
  const q = text(query.q).slice(0, 100).trim();
  const rawStatus = text(query.status);
  const status = rawStatus === "live" || rawStatus === "paused" ? rawStatus : "";
  const page = Math.min(10000, Math.max(1, Math.floor(Number(text(query.page))) || 1));
  const { totals, rows, total, pages } = await ongoingSessions(q, status, page);
  const base = `/${lang}/admin/live-sessions`;
  const to = (n: number) => `${base}?${new URLSearchParams({ q, status, page: String(n) })}`;
  const cards = [
    ["Total ongoing sessions", totals.total],
    ["Currently live", totals.live],
    ["Paused", totals.paused],
    ["Connected viewers", totals.viewers],
  ];

  return (
    <div className="mx-auto grid max-w-7xl gap-5">
      <AutoRefresh />
      <div>
        <h1 className="font-display text-2xl">Live sessions</h1>
        <p className="text-sm text-muted">Ongoing auctions across all auctioneers · updates automatically</p>
      </div>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map(([label, value]) => (
          <div key={label} className="rounded-2xl border border-border bg-background p-4">
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="font-display text-2xl tabular-nums">{Number(value)}</dd>
          </div>
        ))}
      </dl>
      <Card title="Ongoing live sessions">
        <form className="flex flex-wrap gap-2" method="get">
          <input name="q" defaultValue={q} placeholder="Auction, auctioneer or location" aria-label="Search" className={`${field} min-w-56 flex-1`} />
          <select name="status" defaultValue={status} aria-label="Status" className={field}>
            <option value="">All ongoing</option>
            <option value="live">Live</option>
            <option value="paused">Paused</option>
          </select>
          <button type="submit" className="btn">Search</button>
          {(q || status) && <Link href={base} className="rounded-lg border border-border px-4 py-3 font-semibold">Clear</Link>}
        </form>
        {!rows.length ? <p className="text-sm text-muted">No ongoing sessions match the current filters.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full whitespace-nowrap text-left text-sm">
              <thead>
                <tr>{["Auction", "Auctioneer", "Location", "Current lot", "Highest bid", "Bids", "Viewers", "Status", "Started", "Actions"].map((h) => (
                  <th key={h} className="p-2.5 font-semibold">{h}</th>
                ))}</tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-t border-border">
                    <td className="p-2.5 font-semibold">{r.title}</td>
                    <td className="p-2.5">{r.auctioneer}</td>
                    <td className="p-2.5">{r.location}</td>
                    <td className="p-2.5">{r.lot ?? "—"}</td>
                    <td className="p-2.5 tabular-nums">{formatTzs(r.highest_amount)}</td>
                    <td className="p-2.5 tabular-nums">{r.bid_count}</td>
                    <td className="p-2.5 tabular-nums">{r.viewers}</td>
                    <td className="p-2.5">
                      {r.status === "live" ? (
                        <span className="inline-flex items-center gap-1.5 font-bold uppercase text-danger" aria-label="Live">
                          <span className="size-2 animate-pulse rounded-full bg-danger" aria-hidden="true" />Live
                        </span>
                      ) : (
                        <span className="font-bold uppercase text-warning" aria-label="Paused">Paused</span>
                      )}
                    </td>
                    <td className="p-2.5 tabular-nums">{r.started_at ? eastAfricaDate.format(new Date(r.started_at)) : "—"}</td>
                    <td className="p-2.5">
                      <div className="flex items-center gap-2">
                        <Link href={`${base}/${r.id}`} className="rounded-lg border border-border px-3 py-2 font-semibold">Preview</Link>
                        {r.status === "live" && <Link href={`/${lang}/auctions/${r.auction_id}?session=${r.id}`} className="btn">Join Live</Link>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted">
          <span>{total} session{total === 1 ? "" : "s"} · Page {page} of {pages}</span>
          {pages > 1 && (
            <nav className="flex items-center gap-3">
              {page > 1 && <Link href={to(page - 1)} className="rounded-lg border border-border px-3 py-1.5 font-semibold">Previous</Link>}
              {page < pages && <Link href={to(page + 1)} className="rounded-lg border border-border px-3 py-1.5 font-semibold">Next</Link>}
            </nav>
          )}
        </div>
      </Card>
    </div>
  );
}

export default function AdminLiveSessionsPage({ params, searchParams }: { params: Promise<{ lang: string }>; searchParams: Query }) {
  return <Suspense fallback={loading}><Sessions params={params} searchParams={searchParams} /></Suspense>;
}
