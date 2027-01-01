"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { adminChange, type AdminAction } from "@/app/[lang]/admin/(panel)/auctions/actions";
import { AuctioneerPicker, type Person } from "@/components/admin/auctioneer-picker";
import { AuctionForm } from "@/components/auctioneer/auction-form";
import { Modal } from "@/components/auctioneer/auction-table";
import { Icon } from "@/components/ui/icons";
import type { Filters, State } from "@/lib/admin-auctions";
import type { Dictionary } from "@/lib/i18n";
import "@/components/auctioneer/auction-table.css";

export type AdminRow = {
  id: number; title: string; owner: string; location: string; date: string; created: string;
  lots: number; state: State; bannerId: number | null; roomOpen: boolean;
};
type Props = {
  lang: string; rows: AdminRow[]; people: Person[]; filters: Filters; total: number; pageSize: number;
  counts: Partial<Record<State | "all", number>>; a: Dictionary["auctioneer"];
};

const cards = [["", "Total", "all"], ["draft", "Draft", "draft"], ["published", "Published", "published"],
  ["upcoming", "Upcoming", "upcoming"], ["live", "Live", "live"], ["completed", "Completed", "completed"],
  ["cancelled", "Cancelled", "cancelled"]] as const;
const label: Record<AdminAction, string> = { publish: "Publish", unpublish: "Unpublish", cancel: "Cancel auction" };
const can = (action: AdminAction, row: AdminRow) =>
  action === "publish" ? row.state === "draft"
    : !row.roomOpen && (row.state === "published" || row.state === "upcoming" || (action === "cancel" && row.state === "draft"));

export function AuctionList({ lang, rows, people, filters, total, pageSize, counts, a }: Props) {
  const router = useRouter();
  const [q, setQ] = useState(filters.q);
  const [bulk, setBulk] = useState<AdminAction | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [asking, setAsking] = useState<{ action: AdminAction; ids: number[] } | null>(null);
  const [message, setMessage] = useState("");
  const [adding, setAdding] = useState(false);
  const [busy, start] = useTransition();
  const base = `/${lang}/admin/auctions`;
  const last = Math.max(1, Math.ceil(total / pageSize));

  // Filters live in the address, so the server does the searching and paging.
  const go = (change: Partial<Filters>) => {
    const next = { ...filters, q, page: 1, ...change };
    const query = new URLSearchParams(Object.entries(next).filter(([k, v]) => v && !(k === "page" && v === 1)).map(([k, v]) => [k, String(v)]));
    setSelected([]);
    router.push(`${base}?${query}`);
  };

  const run = () => {
    if (!asking) return;
    start(async () => {
      const r = await adminChange(asking.action, asking.ids).catch(() => ({ done: 0, skipped: -1 }));
      setMessage(r.skipped < 0 ? "The change failed."
        : `${r.done} changed.${r.skipped ? ` ${r.skipped} skipped: wrong status, open live room, or missing banner or lot photo.` : ""}`);
      setAsking(null);
      setBulk(null);
      setSelected([]);
      router.refresh();
    });
  };

  const eligible = bulk ? rows.filter((r) => can(bulk, r)).map((r) => r.id) : [];

  return (
    <div className="erp-page">
      <div className="erp-head">
        <button type="button" className="erp-btn is-primary" onClick={() => setAdding(true)}>Create Auction</button>
      </div>
      <div className="erp-cards">
        {cards.map(([status, name, key]) => (
          <button key={key} type="button" className={`erp-card ${filters.status === status ? "is-active" : ""}`} onClick={() => go({ status })}>
            <span className="erp-card-title">{name}</span>
            <span className="erp-card-count">{counts[key] ?? 0}</span>
          </button>
        ))}
      </div>

      <form className="erp-bar" onSubmit={(e) => { e.preventDefault(); go({}); }}>
        <AuctioneerPicker people={people} value={filters.owner} all="All Auctioneers" onChange={(owner) => go({ owner })} />
        <select aria-label="Status" className="erp-input" value={filters.status} onChange={(e) => go({ status: e.target.value })}>
          <option value="">All statuses</option>
          {cards.slice(1).map(([status, name]) => <option key={status} value={status}>{name}</option>)}
        </select>
        <label>From <input type="date" className="erp-input" value={filters.from} onChange={(e) => go({ from: e.target.value })} /></label>
        <label>To <input type="date" className="erp-input" value={filters.to} onChange={(e) => go({ to: e.target.value })} /></label>
        <select aria-label="Sort" className="erp-input" value={filters.sort} onChange={(e) => go({ sort: e.target.value })}>
          <option value="">Latest date first</option>
          <option value="oldest">Earliest date first</option>
          <option value="created">Recently created</option>
          <option value="title">Title A to Z</option>
        </select>
        <input type="search" className="erp-input" aria-label="Search" placeholder="Title, auctioneer or location" value={q} onChange={(e) => setQ(e.target.value)} />
        <button type="submit" className="erp-btn">Search</button>
        <button type="button" className="erp-btn" onClick={() => { setQ(""); router.push(base); }}>Reset</button>
      </form>

      <div className="erp-bar">
        <select aria-label="Bulk actions" className="erp-input" value={bulk ?? ""}
          onChange={(e) => { setBulk((e.target.value || null) as AdminAction | null); setSelected([]); }}>
          <option value="">Bulk actions</option>
          {(Object.keys(label) as AdminAction[]).map((k) => <option key={k} value={k}>{label[k]}</option>)}
        </select>
        {bulk && (
          <>
            <button type="button" className="erp-link" onClick={() => setSelected(eligible)}>Select all eligible on this page</button>
            <button type="button" className="erp-btn is-primary" disabled={!selected.length} onClick={() => setAsking({ action: bulk, ids: selected })}>
              {label[bulk]} ({selected.length})
            </button>
          </>
        )}
      </div>
      {message && <p role="status" className="erp-note">{message}</p>}

      {!rows.length ? <div className="erp-empty"><p>No auctions match these filters.</p></div> : (
        <div className="erp-table-wrap" style={{ display: "block" }}>
          <table className="erp-table">
            <thead>
              <tr>
                {bulk && <th />}
                {["Auction Title", "Assigned Auctioneer", "Location", "Scheduled", "Lots", "Status", "Created", "Actions"].map((h) => <th key={h}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  {bulk && (
                    <td><input type="checkbox" aria-label={row.title} disabled={!can(bulk, row)} checked={selected.includes(row.id)}
                      onChange={() => setSelected(selected.includes(row.id) ? selected.filter((n) => n !== row.id) : [...selected, row.id])} /></td>
                  )}
                  <td><Link className="erp-name" href={`${base}/${row.id}`}>{row.title}</Link></td>
                  <td>{row.owner}</td>
                  <td>{row.location}</td>
                  <td className="whitespace-nowrap">{row.date}</td>
                  <td>{row.lots}</td>
                  <td><span className={`erp-badge capitalize ${["published", "upcoming", "live"].includes(row.state) ? "is-published" : ""}`}>{row.state}</span></td>
                  <td className="whitespace-nowrap">{row.created}</td>
                  <td>
                    <div className="erp-actions">
                      <Link className="erp-icon" href={`${base}/${row.id}`} title="Preview and manage lots" aria-label="Preview"><Icon name="view" className="size-4" /></Link>
                      {!["live", "completed", "cancelled"].includes(row.state) && (
                        <Link className="erp-icon" href={`${base}/${row.id}/edit`} title="Edit" aria-label="Edit"><Icon name="edit" className="size-4" /></Link>
                      )}
                      {(Object.keys(label) as AdminAction[]).filter((k) => can(k, row)).map((k) => (
                        <button key={k} type="button" className="erp-btn" onClick={() => setAsking({ action: k, ids: [row.id] })}>{k === "cancel" ? "Cancel" : label[k]}</button>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="erp-pages">
        <span>Total: {total} · Page {filters.page}/{last}</span>
        <div>
          <button type="button" className="erp-page-btn" disabled={filters.page <= 1} onClick={() => go({ page: filters.page - 1 })}>Previous</button>
          <button type="button" className="erp-page-btn" disabled={filters.page >= last} onClick={() => go({ page: filters.page + 1 })}>Next</button>
        </div>
      </div>

      {adding && (
        <Modal wide onClose={() => setAdding(false)}>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-semibold">Create Auction</h2>
            <button type="button" className="erp-btn" onClick={() => setAdding(false)}>Close</button>
          </div>
          <AuctionForm lang={lang} id={0} bannerId={null} initial={{ title: "", description: "", location: "", date: "", time: "" }} t={a}
            assign={{ people, ownerId: 0 }} base={base} onSaved={() => setAdding(false)} />
        </Modal>
      )}
      {asking && (
        <Modal onClose={() => setAsking(null)}>
          <h2 className="text-lg font-semibold">{label[asking.action]}</h2>
          <p className="mt-3 text-sm text-muted">Apply to {asking.ids.length} auction(s)?{asking.action === "cancel" && " Subscribers are told, and it cannot be undone here."}</p>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className="erp-btn" disabled={busy} onClick={() => setAsking(null)}>Back</button>
            <button type="button" className="erp-btn is-primary" disabled={busy} onClick={run}>Confirm</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
