"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AuctioneerPicker, type Person } from "@/components/admin/auctioneer-picker";
import { eastAfricaDate } from "@/components/admin/ui";
import { Modal } from "@/components/auctioneer/auction-table";
import { Icon } from "@/components/ui/icons";
import type { BidDetail, BidFilters, BidRow, Indicator, LiveRounds } from "@/lib/admin-bids";
import { formatTzs, toCents, validAmount } from "@/lib/money";
import "@/components/auctioneer/auction-table.css";
import "@/components/admin/auction-list.css";
import "@/components/admin/live-sessions.css";
import "./bid-management.css";

type Summary = { total: number; accepted: number; rejected: number; activeRounds: number; value: string };
type Options = { auctions: Person[]; owners: Person[]; lots: { value: string; name: string }[] };
type Props = {
  lang: string; rows: BidRow[]; total: number; filters: BidFilters; options: Options;
  summary: Summary; live: LiveRounds; indicators: Indicator[]; sizes: number[]; defaultSize: number;
  initialDetail: BidDetail | null; mark: string;
};

const noAdvanced: Partial<BidFilters> = { auction: 0, owner: 0, lot: "", status: "", from: "", to: "", min: "", max: "" };
const stamp = (iso: string | null) => {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : eastAfricaDate.format(d);
};
const reasonText = (reason: string | null) => ({
  low: "Below the minimum permitted bid",
  closed: "Bidding was not open",
  moved: "Bidding had moved to another lot or round",
  stale: "Bidding changed while the bid was being processed",
  denied: "Bidder was not permitted to bid",
  slow: "Too many bid attempts in a short time",
  failed: "Could not be recorded",
}[reason ?? ""] ?? reason ?? "—");

function FilterPanel({ filters, options, onApply, onClear, onClose }: {
  filters: BidFilters; options: Options;
  onApply: (next: Partial<BidFilters>) => void; onClear: () => void; onClose: () => void;
}) {
  const [draft, setDraft] = useState(filters);
  const [error, setError] = useState("");
  const set = (change: Partial<BidFilters>) => { setDraft({ ...draft, ...change }); setError(""); };

  const apply = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (draft.from && draft.to && draft.from > draft.to) return setError("Date from cannot be after date to.");
    if ([draft.min, draft.max].some((v) => v && !validAmount(v))) return setError("Enter amounts as plain numbers with at most 2 decimal places.");
    // Compared as whole cents: as text, "9" would sort above "10".
    if (draft.min && draft.max && toCents(draft.min) > toCents(draft.max)) return setError("Minimum amount cannot be above maximum amount.");
    const { auction, owner, lot, status, from, to, min, max } = draft;
    onApply({ auction, owner, lot, status, from, to, min, max });
  };

  return (
    <dialog ref={(node) => { if (node && !node.open) node.showModal(); }} onClose={onClose} aria-label="More bid filters" className="erp-drawer">
      <form onSubmit={apply}>
        <div className="erp-drawer-head">
          <h2 className="text-lg font-semibold">More Filters</h2>
          <button type="button" className="erp-btn" onClick={onClose}>Close</button>
        </div>
        <div className="erp-drawer-body">
          <label className="erp-field">
            Auction
            <select className="erp-input" value={draft.auction} onChange={(e) => set({ auction: Number(e.target.value), lot: "" })}>
              <option value={0}>All auctions</option>
              {options.auctions.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </label>
          <div className="erp-field">
            Auctioneer
            <AuctioneerPicker people={options.owners} value={draft.owner} all="All Auctioneers" onChange={(owner) => set({ owner })} />
          </div>
          <label className="erp-field">
            Lot
            <select className="erp-input" value={draft.lot} onChange={(e) => set({ lot: e.target.value })}>
              <option value="">All lots</option>
              {options.lots.map((l) => <option key={l.value} value={l.value}>{l.name}</option>)}
            </select>
          </label>
          <label className="erp-field">
            Bid status
            <select className="erp-input" value={draft.status} onChange={(e) => set({ status: e.target.value as BidFilters["status"] })}>
              <option value="">All statuses</option>
              <option value="accepted">Accepted</option>
              <option value="rejected">Rejected</option>
            </select>
          </label>
          <label className="erp-field">
            Date from
            <input type="date" className="erp-input" value={draft.from} max={draft.to || undefined} onChange={(e) => set({ from: e.target.value })} />
          </label>
          <label className="erp-field">
            Date to
            <input type="date" className="erp-input" value={draft.to} min={draft.from || undefined} onChange={(e) => set({ to: e.target.value })} />
          </label>
          <label className="erp-field">
            Minimum amount (TZS)
            <input type="number" min="0" step="0.01" className="erp-input" placeholder="Any amount" value={draft.min} onChange={(e) => set({ min: e.target.value })} />
          </label>
          <label className="erp-field">
            Maximum amount (TZS)
            <input type="number" min="0" step="0.01" className="erp-input" placeholder="Any amount" value={draft.max} onChange={(e) => set({ max: e.target.value })} />
          </label>
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        </div>
        <div className="erp-drawer-foot">
          <button type="button" className="erp-btn" onClick={onClear}>Clear All</button>
          <button type="submit" className="erp-btn is-primary">Apply Filters</button>
        </div>
      </form>
    </dialog>
  );
}

function BidDetails({ detail, onClose }: { detail: BidDetail | null; onClose: () => void }) {
  const { bid, history } = detail ?? {};
  return (
    <Modal wide onClose={onClose}>
      <div className="erp-detail">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Bid Details {bid ? `· ${bid.ref}` : ""}</h2>
          <button type="button" className="erp-btn" onClick={onClose}>Close</button>
        </div>
        {!bid ? <p className="text-sm text-muted">Loading bid details…</p> : (
          <>
            <dl className="erp-detail-grid">
              <div><dt>Bid reference</dt><dd>{bid.ref}</dd></div>
              <div><dt>Status</dt><dd><span className={`erp-badge capitalize ${bid.status === "accepted" ? "is-published" : "is-rejected"}`}>{bid.status}</span></dd></div>
              <div><dt>Auction</dt><dd>{bid.auction}</dd></div>
              <div><dt>Auctioneer</dt><dd>{bid.auctioneer}</dd></div>
              <div><dt>Lot</dt><dd>{bid.lotNumber === "—" ? bid.lot : `Lot ${bid.lotNumber}: ${bid.lot}`}</dd></div>
              <div><dt>Bidder</dt><dd>{bid.bidder}</dd></div>
              {bid.email && <div><dt>Email</dt><dd>{bid.email}</dd></div>}
              {bid.phone && <div><dt>Phone</dt><dd>{bid.phone}</dd></div>}
              <div><dt>Bid amount</dt><dd className="erp-money">{formatTzs(bid.amount)}</dd></div>
              <div><dt>Previous highest bid</dt><dd className="erp-money">{formatTzs(bid.previous)}</dd></div>
              <div><dt>Minimum permitted at submission</dt><dd className="erp-money">{formatTzs(bid.minimum)}</dd></div>
              <div><dt>Submitted at (EAT)</dt><dd>{stamp(bid.at)}</dd></div>
              <div><dt>Bidding round</dt><dd>#{bid.roundId} · {bid.roundStatus}{bid.outcome ? ` · ${bid.outcome}` : ""}</dd></div>
              {bid.status === "rejected" && <div><dt>Rejection reason</dt><dd>{reasonText(bid.reason)}</dd></div>}
              <div><dt>Confirmed auction winner</dt><dd>{bid.winner ? "Yes — confirmed winner for this lot" : "No — an accepted bid is not a confirmed winner"}</dd></div>
            </dl>
            <p className="erp-lock"><Icon name="key" className="size-4" />Read-only bidding ledger. Accepted bids cannot be edited or deleted here.</p>
            <div className="erp-section-title">
              <span>Related bidding history · Round #{bid.roundId}</span>
              <span className="text-xs font-normal text-muted">Latest {history?.length ?? 0} recorded entries (EAT)</span>
            </div>
            {history && history.length ? (
              <div className="erp-table-wrap live-scroll">
                <table className="erp-table">
                  <thead><tr><th>Reference</th><th>Bidder</th><th>Amount</th><th>Status</th><th>Time (EAT)</th><th>Reason</th></tr></thead>
                  <tbody>
                    {history.map((h) => (
                      <tr key={h.ref}>
                        <td className="erp-bid-ref">{h.ref}</td>
                        <td>{h.bidder}</td>
                        <td className="erp-money">{formatTzs(h.amount)}</td>
                        <td><span className={`erp-badge capitalize ${h.status === "accepted" ? "is-published" : "is-rejected"}`}>{h.status}</span></td>
                        <td>{stamp(h.at)}</td>
                        <td>{h.status === "rejected" ? reasonText(h.reason) : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="text-sm text-muted">No other entries recorded for this round.</p>}
          </>
        )}
      </div>
    </Modal>
  );
}

// Live changes arrive over the existing auction pub/sub channel; each change mark triggers a server refresh.
function LiveUpdates({ mark }: { mark: string }) {
  const router = useRouter();
  const seen = useRef(mark);
  useEffect(() => {
    if (mark !== seen.current) seen.current = mark;
  }, [mark]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => { if (document.visibilityState === "visible") router.refresh(); }, 350);
    };
    const source = new EventSource("/api/admin-bids/events");
    source.addEventListener("bids", (event) => {
      try {
        const data = JSON.parse((event as MessageEvent).data) as { mark?: string };
        if (data.mark && data.mark !== seen.current) {
          seen.current = data.mark;
          refresh();
        }
      } catch {
        // Ignore malformed frames; the next change mark will refresh.
      }
    });
    // Fallback when a proxy drops the SSE stream.
    const poll = setInterval(() => { if (source.readyState !== EventSource.OPEN) refresh(); }, 10000);
    return () => { clearTimeout(timer); clearInterval(poll); source.close(); };
  }, [router]);
  return null;
}

export function BidManagement({ lang, rows, total, filters, options, summary, live, indicators, sizes, defaultSize, initialDetail, mark }: Props) {
  const router = useRouter();
  const [panel, setPanel] = useState(false);
  const [detailRef, setDetailRef] = useState(initialDetail?.bid.ref ?? "");
  const [detail, setDetail] = useState<BidDetail | null>(initialDetail);
  const search = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef(filters);
  const base = `/${lang}/admin/bids`;
  const last = Math.max(1, Math.ceil(total / filters.size));
  const first = (filters.page - 1) * filters.size;

  useEffect(() => {
    latest.current = filters;
    if (search.current && document.activeElement !== search.current) search.current.value = filters.q;
  }, [filters]);
  // Keeps the details dialog in step with the URL (including Back / Forward).
  const [served, setServed] = useState(initialDetail);
  if (served !== initialDetail) {
    setServed(initialDetail);
    setDetailRef(initialDetail?.bid.ref ?? "");
    if (initialDetail) setDetail(initialDetail);
  }
  useEffect(() => () => clearTimeout(timer.current), []);

  const queryString = (f: BidFilters, detail = "") => {
    const params = new URLSearchParams(Object.entries(f)
      .filter(([k, v]) => v && !(k === "page" && v === 1) && !(k === "size" && v === defaultSize))
      .map(([k, v]) => [k, String(v)]));
    if (detail) params.set("detail", detail);
    return params.toString();
  };
  const go = (change: Partial<BidFilters>, keepPage = false, detail = "") => {
    clearTimeout(timer.current);
    const next = { ...latest.current, q: search.current?.value.trim() ?? "", ...(keepPage ? {} : { page: 1 }), ...change };
    latest.current = next;
    if (search.current) search.current.value = next.q;
    const q = queryString(next, detail);
    router.push(q ? `${base}?${q}` : base, { scroll: false });
  };
  const type = () => { clearTimeout(timer.current); timer.current = setTimeout(() => go({}), 400); };
  const openDetail = (ref: string) => {
    setDetailRef(ref);
    setDetail(null);
    const q = queryString(latest.current, ref);
    router.replace(q ? `${base}?${q}` : base, { scroll: false });
    fetch(`/api/admin-bids?detail=${encodeURIComponent(ref)}`)
      .then((r) => r.ok ? r.json() : null)
      .then((data: BidDetail | null) => { if (data?.bid.ref === ref) setDetail(data); })
      .catch(() => setDetail(null));
  };
  const closeDetail = () => {
    setDetailRef("");
    setDetail(null);
    go({}, true, "");
  };
  const chips: [string, Partial<BidFilters>][] = [];
  if (filters.q) chips.push([`Search: ${filters.q}`, { q: "" }]);
  if (filters.auction) chips.push([`Auction: ${options.auctions.find((o) => o.id === filters.auction)?.name ?? filters.auction}`, { auction: 0 }]);
  if (filters.owner) chips.push([`Auctioneer: ${options.owners.find((o) => o.id === filters.owner)?.name ?? filters.owner}`, { owner: 0 }]);
  if (filters.lot) chips.push([`Lot: ${options.lots.find((l) => l.value === filters.lot)?.name ?? filters.lot}`, { lot: "" }]);
  if (filters.status) chips.push([`Status: ${filters.status}`, { status: "" }]);
  if (filters.from) chips.push([`From: ${filters.from}`, { from: "" }]);
  if (filters.to) chips.push([`To: ${filters.to}`, { to: "" }]);
  if (filters.min) chips.push([`Min: ${formatTzs(filters.min)}`, { min: "" }]);
  if (filters.max) chips.push([`Max: ${formatTzs(filters.max)}`, { max: "" }]);
  const advanced = chips.length - (filters.q ? 1 : 0);

  const badge = (row: BidRow) => (
    <span className={`erp-badge capitalize ${row.status === "accepted" ? "is-published" : "is-rejected"}`}>{row.status}</span>
  );
  const exportQuery = queryString(filters);
  const exportHref = `/api/admin-bids/export${exportQuery ? `?${exportQuery}` : ""}`;

  return (
    <div className="erp-page">
      <LiveUpdates mark={mark} />
      <div className="erp-head">
        <a className="erp-btn erp-excel" href={exportHref}>
          <Icon name="sheet" className="size-4" />Export CSV
        </a>
      </div>

      <div className="erp-cards">
        <button type="button" aria-pressed={!filters.status} className={`erp-card ${!filters.status ? "is-active" : ""}`} onClick={() => go({ status: "" })}>
          <span className="erp-card-title">Total bids</span>
          <span className="erp-card-count">{summary.total}</span>
        </button>
        <button type="button" aria-pressed={filters.status === "accepted"} className={`erp-card ${filters.status === "accepted" ? "is-active" : ""}`} onClick={() => go({ status: "accepted" })}>
          <span className="erp-card-title">Accepted</span>
          <span className="erp-card-count">{summary.accepted}</span>
        </button>
        <button type="button" aria-pressed={filters.status === "rejected"} className={`erp-card ${filters.status === "rejected" ? "is-active" : ""}`} onClick={() => go({ status: "rejected" })}>
          <span className="erp-card-title">Rejected</span>
          <span className="erp-card-count">{summary.rejected}</span>
        </button>
        <button type="button" className="erp-card" onClick={() => document.getElementById("live-rounds")?.scrollIntoView({ behavior: "smooth" })}>
          <span className="erp-card-title">Active bidding rounds</span>
          <span className="erp-card-count">{summary.activeRounds}</span>
        </button>
        <div className="erp-card">
          <span className="erp-card-title">Total bidding value (accepted only)</span>
          <span className="erp-card-count erp-money">{formatTzs(summary.value)}</span>
        </div>
      </div>

      <div className="erp-bar">
        <div className="erp-bar-right">
          <AuctioneerPicker people={options.owners} value={filters.owner} all="All Auctioneers" onChange={(owner) => go({ owner })} />
          <select aria-label="Auction" className="erp-input" value={filters.auction} onChange={(e) => go({ auction: Number(e.target.value), lot: "" })}>
            <option value={0}>All auctions</option>
            {options.auctions.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
          <select aria-label="Bid status" className="erp-input" value={filters.status} onChange={(e) => go({ status: e.target.value as BidFilters["status"] })}>
            <option value="">All statuses</option>
            <option value="accepted">Accepted</option>
            <option value="rejected">Rejected</option>
          </select>
          <div className="erp-search">
            <Icon name="search" className="size-4" />
            <input ref={search} type="search" className="erp-input" aria-label="Search bids" placeholder="Bidder, auction, lot or reference"
              maxLength={150} defaultValue={filters.q} onChange={type} onKeyDown={(e) => { if (e.key === "Enter") go({}); }} />
          </div>
          <button type="button" className="erp-btn" aria-haspopup="dialog" onClick={() => setPanel(true)}>
            More Filters{advanced ? ` (${advanced})` : ""}
          </button>
        </div>
      </div>

      {chips.length > 0 && (
        <div className="erp-chips">
          {chips.map(([text, change]) => (
            <button key={text} type="button" className="erp-chip" title="Remove filter" onClick={() => go(change)}>{text} <span aria-hidden="true">×</span></button>
          ))}
          <button type="button" className="erp-link" onClick={() => go({ ...noAdvanced, q: "" })}>Reset all</button>
        </div>
      )}

      {!rows.length ? (
        <div className="erp-empty">
          <Icon name="sheet" className="size-10" />
          <p>{chips.length ? "No bids match these filters." : "No bidding records yet."}</p>
        </div>
      ) : (
        <>
          <div className="erp-table-wrap is-fit">
            <table className="erp-table">
              <thead>
                <tr>
                  <th className="fit-no fit-md">#</th>
                  <th className="fit-lg">Reference</th>
                  <th className="fit-title">Auction</th>
                  <th className="fit-md">Auctioneer</th>
                  <th className="fit-lg">Lot</th>
                  <th className="fit-md">Bidder</th>
                  <th className="fit-money">Amount (TZS)</th>
                  <th className="fit-money">Previous highest</th>
                  <th className="fit-date fit-lg">Date &amp; time (EAT)</th>
                  <th className="fit-status">Status</th>
                  <th className="fit-act-2 is-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => (
                  <tr key={`${row.status}-${row.id}`}>
                    <td className="is-narrow fit-md">{first + index + 1}</td>
                    <td className="erp-bid-ref fit-lg" title={row.ref}>{row.ref}</td>
                    <td><div className="erp-name" title={row.auction}>{row.auction}</div></td>
                    <td className="fit-md" title={row.auctioneer}>{row.auctioneer}</td>
                    <td className="fit-lg" title={row.lotNumber === "—" ? row.lot : `Lot ${row.lotNumber}: ${row.lot}`}>
                      {row.lotNumber === "—" ? row.lot : `${row.lotNumber} · ${row.lot}`}
                    </td>
                    <td className="fit-md" title={row.bidder}>{row.bidder}</td>
                    <td className="erp-money fit-money">{formatTzs(row.amount)}</td>
                    <td className="erp-money fit-money">{formatTzs(row.previous)}</td>
                    <td className="fit-date fit-lg">{stamp(row.at)}</td>
                    <td>
                      {badge(row)}
                      {row.winner && <span className="erp-badge is-published ml-1" title="Confirmed lot winner">Winner</span>}
                    </td>
                    <td className="is-right">
                      <div className="erp-actions">
                        <button type="button" className="erp-icon" title="View details" aria-label={`View details for ${row.ref}`}
                          onClick={() => openDetail(row.ref)}><Icon name="view" className="size-4" /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="erp-mobile">
            {rows.map((row, index) => (
              <div key={`${row.status}-${row.id}`} className="erp-mcard">
                <div className="erp-mcard-top">
                  <div className="erp-name">{row.ref} · {row.auction}</div>
                  {badge(row)}
                </div>
                <p className="break-words text-muted">
                  #{first + index + 1} · {row.auctioneer} · Lot {row.lotNumber}: {row.lot} · {row.bidder}
                </p>
                <p className="font-semibold">{formatTzs(row.amount)} <span className="font-normal text-muted">· Previous: {formatTzs(row.previous)} · {stamp(row.at)}</span></p>
                {row.winner && <span className="erp-badge is-published">Confirmed winner</span>}
                <div className="erp-actions">
                  <button type="button" className="erp-btn" onClick={() => openDetail(row.ref)}>View Details</button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      <div className="erp-pages">
        <div>
          <button type="button" className="erp-page-btn" disabled={filters.page <= 1} onClick={() => go({ page: filters.page - 1 }, true)}>Prev</button>
          {Array.from({ length: last }, (_, i) => i + 1).filter((n) => Math.abs(n - filters.page) <= 2).map((n) => (
            <button key={n} type="button" className="erp-page-btn" aria-current={n === filters.page ? "page" : undefined} onClick={() => go({ page: n }, true)}>{n}</button>
          ))}
          <button type="button" className="erp-page-btn" disabled={filters.page >= last} onClick={() => go({ page: filters.page + 1 }, true)}>Next</button>
        </div>
        <div className="text-muted">
          <span>Total: {total} · Page {filters.page}/{last}</span>
          <select aria-label="Rows per page" value={filters.size} className="erp-page-btn" onChange={(e) => go({ size: Number(e.target.value) })}>
            {sizes.map((n) => <option key={n} value={n}>{n} / Page</option>)}
          </select>
        </div>
      </div>

      <section id="live-rounds" className="grid gap-3">
        <div className="erp-section-title">
          <span>Live Bidding Rounds</span>
          <span className="text-xs font-normal text-muted">Updates automatically · {live.rows.length} open round(s) (EAT)</span>
        </div>
        {!live.rows.length ? (
          <div className="erp-empty"><p>No auctions are currently accepting bids.</p></div>
        ) : (
          <div className="erp-table-wrap live-scroll">
            <table className="erp-table">
              <thead>
                <tr><th>Auction</th><th>Auctioneer</th><th>Current lot</th><th>Highest accepted bid</th>
                  <th>Leading bidder</th><th>Minimum next bid</th><th>Accepted bids</th><th>Bidding status</th><th className="is-right">Monitor</th></tr>
              </thead>
              <tbody>
                {live.rows.map((r) => (
                  <tr key={r.id}>
                    <td className="font-semibold">{r.auction}</td>
                    <td>{r.auctioneer}</td>
                    <td>{r.lot}</td>
                    <td className="erp-money">{formatTzs(r.highest)}</td>
                    <td>{r.leader || "—"}</td>
                    <td className="erp-money">{formatTzs(r.next)}</td>
                    <td>{r.count}</td>
                    <td><span className={`erp-badge ${r.paused ? "is-paused" : r.accepting ? "is-live" : ""}`}>
                      {r.paused ? "Paused" : r.accepting ? "Accepting bids" : "Not accepting"}
                    </span></td>
                    <td className="is-right">
                      {r.sessionId > 0 && (
                        <Link className="erp-icon" title="Open Admin Live Session" aria-label={`Open live session for ${r.auction}`}
                          href={`/${lang}/admin/live-sessions/${r.sessionId}`}><Icon name="live" className="size-4" /></Link>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="grid gap-3">
        <div className="erp-section-title">
          <span>Bid Integrity Indicators</span>
          <span className="text-xs font-normal text-muted">Recorded attempts in the last 7 days · EAT</span>
        </div>
        <p className="text-sm text-muted">Signals for administrative investigation only. They are not accusations or penalties and require review of the underlying bid records.</p>
        {!indicators.length ? (
          <div className="erp-empty"><p>No unusual bidding patterns recorded in the last 7 days.</p></div>
        ) : (
          <div className="erp-table-wrap live-scroll">
            <table className="erp-table">
              <thead><tr><th>Indicator</th><th>Bidder</th><th>Auction</th><th>Recorded attempts</th><th>Last attempt (EAT)</th></tr></thead>
              <tbody>
                {indicators.map((s, i) => (
                  <tr key={`${s.kind}-${s.bidderId}-${s.auctionId}-${i}`}>
                    <td className="font-semibold">{s.kind}</td>
                    <td>{s.bidder}</td>
                    <td>{s.auction}</td>
                    <td>{s.count}</td>
                    <td>{stamp(s.lastAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {panel && (
        <FilterPanel filters={filters} options={options} onClose={() => setPanel(false)}
          onApply={(next) => { setPanel(false); go(next); }} onClear={() => { setPanel(false); go({ ...noAdvanced, q: "" }); }} />
      )}
      {detailRef && <BidDetails detail={detail} onClose={closeDetail} />}
    </div>
  );
}
