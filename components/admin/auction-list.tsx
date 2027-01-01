"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { adminChange, type AdminAction } from "@/app/[lang]/admin/(panel)/auctions/actions";
import { AuctioneerPicker, type Person } from "@/components/admin/auctioneer-picker";
import { AuctionForm } from "@/components/auctioneer/auction-form";
import { Modal } from "@/components/auctioneer/auction-table";
import { Icon } from "@/components/ui/icons";
import type { Filters, State } from "@/lib/admin-auctions";
import type { Dictionary } from "@/lib/i18n";
import "@/components/auctioneer/auction-table.css";
import "./auction-list.css";

export type AdminRow = {
  id: number; title: string; owner: string; location: string; date: string;
  lots: number; state: State; bannerId: number | null; roomOpen: boolean;
};
type Options = { locations: string[]; categories: Person[] };
type Props = {
  lang: string; rows: AdminRow[]; people: Person[]; options: Options; filters: Filters; total: number;
  sizes: number[]; defaultSize: number; counts: Partial<Record<State | "all", number>>; a: Dictionary["auctioneer"];
};

const cards = [["", "Total", "all"], ["draft", "Draft", "draft"], ["published", "Published", "published"],
  ["upcoming", "Upcoming", "upcoming"], ["live", "Live", "live"], ["completed", "Completed", "completed"],
  ["cancelled", "Cancelled", "cancelled"]] as const;
const label: Record<AdminAction, string> = { publish: "Publish", unpublish: "Unpublish", cancel: "Cancel auction" };
const actionNames = Object.keys(label) as AdminAction[];
const can = (action: AdminAction, row: AdminRow) =>
  action === "publish" ? row.state === "draft"
    : !row.roomOpen && (row.state === "published" || row.state === "upcoming" || (action === "cancel" && row.state === "draft"));

const sortNames: Record<string, string> = { oldest: "Earliest date first", created: "Recently created", title: "Title A to Z" };
const lotNames: Record<string, string> = { with: "Has lots", without: "No lots" };
const bannerNames: Record<string, string> = { with: "Has banner", without: "Missing banner" };
// What Clear All resets: everything in the side panel. The search box is left alone.
const noAdvanced = { owner: 0, status: "", from: "", to: "", location: "", category: 0, lots: "", banner: "", sort: "" };

function FilterPanel({ filters, people, options, onApply, onClear, onClose }: {
  filters: Filters; people: Person[]; options: Options;
  onApply: (next: Partial<Filters>) => void; onClear: () => void; onClose: () => void;
}) {
  const [draft, setDraft] = useState(filters);
  const [error, setError] = useState("");
  const set = (change: Partial<Filters>) => { setDraft({ ...draft, ...change }); setError(""); };

  const apply = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (draft.from && draft.to && draft.from > draft.to) return setError("\"Scheduled from\" cannot be after \"Scheduled to\".");
    const { owner, status, from, to, location, category, lots, banner, sort } = draft;
    onApply({ owner, status, from, to, location: location.trim(), category, lots, banner, sort });
  };

  const select = (title: string, key: "status" | "lots" | "banner" | "sort", first: string, names: Record<string, string>) => (
    <label className="erp-field">
      {title}
      <select className="erp-input" value={draft[key]} onChange={(e) => set({ [key]: e.target.value })}>
        <option value="">{first}</option>
        {Object.entries(names).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
      </select>
    </label>
  );

  return (
    <dialog ref={(node) => { if (node && !node.open) node.showModal(); }} onClose={onClose} aria-label="More filters" className="erp-drawer">
      <form onSubmit={apply}>
        <div className="erp-drawer-head">
          <h2 className="text-lg font-semibold">More Filters</h2>
          <button type="button" className="erp-btn" onClick={onClose}>Close</button>
        </div>
        <div className="erp-drawer-body">
          <label className="erp-field">
            Scheduled date from
            <input type="date" className="erp-input" value={draft.from} max={draft.to || undefined} onChange={(e) => set({ from: e.target.value })} />
          </label>
          <label className="erp-field">
            Scheduled date to
            <input type="date" className="erp-input" value={draft.to} min={draft.from || undefined} onChange={(e) => set({ to: e.target.value })} />
          </label>
          <div className="erp-field">
            Auctioneer
            <AuctioneerPicker people={people} value={draft.owner} all="All Auctioneers" onChange={(owner) => set({ owner })} />
          </div>
          {select("Auction status", "status", "All statuses", Object.fromEntries(cards.slice(1).map(([status, name]) => [status, name])))}
          <label className="erp-field">
            Location
            <input className="erp-input" list="auction-locations" maxLength={150} placeholder="Any location" value={draft.location}
              onChange={(e) => set({ location: e.target.value })} />
            <datalist id="auction-locations">{options.locations.map((name) => <option key={name} value={name} />)}</datalist>
          </label>
          <label className="erp-field">
            Lot category
            <select className="erp-input" value={draft.category} onChange={(e) => set({ category: Number(e.target.value) })}>
              <option value={0}>All categories</option>
              {options.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          {select("Lots", "lots", "Any", lotNames)}
          {select("Banner", "banner", "Any", bannerNames)}
          {select("Sort by", "sort", "Latest date first", sortNames)}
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

export function AuctionList({ lang, rows, people, options, filters, total, sizes, defaultSize, counts, a }: Props) {
  const router = useRouter();
  const [panel, setPanel] = useState(false);
  const [menu, setMenu] = useState(false);
  const [bulk, setBulk] = useState<AdminAction | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [asking, setAsking] = useState<{ action: AdminAction; ids: number[] } | null>(null);
  const [message, setMessage] = useState("");
  const [adding, setAdding] = useState(false);
  const [busy, start] = useTransition();
  const search = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // The newest filters asked for, which may be ahead of what the server has sent back.
  const latest = useRef(filters);
  const base = `/${lang}/admin/auctions`;
  const last = Math.max(1, Math.ceil(total / filters.size));
  const first = (filters.page - 1) * filters.size;

  useEffect(() => {
    latest.current = filters;
    // Keeps the search box right after Back, Forward or a removed filter, without overwriting typing.
    if (search.current && document.activeElement !== search.current) search.current.value = filters.q;
  }, [filters]);
  useEffect(() => () => clearTimeout(timer.current), []);

  // Filters live in the address, so the server does the searching and paging.
  // Any change goes back to page 1 unless it is a page change.
  const go = (change: Partial<Filters>) => {
    clearTimeout(timer.current);
    const next = { ...latest.current, q: search.current?.value.trim() ?? "", page: 1, ...change };
    latest.current = next;
    if (search.current) search.current.value = next.q;
    const query = new URLSearchParams(Object.entries(next)
      .filter(([k, v]) => v && !(k === "page" && v === 1) && !(k === "size" && v === defaultSize))
      .map(([k, v]) => [k, String(v)])).toString();
    setSelected([]);
    setMessage("");
    router.push(query ? `${base}?${query}` : base, { scroll: false });
  };
  const type = () => { clearTimeout(timer.current); timer.current = setTimeout(() => go({}), 400); };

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
  const chosen = selected.filter((id) => eligible.includes(id));
  const toggle = (id: number) => setSelected(chosen.includes(id) ? chosen.filter((n) => n !== id) : [...chosen, id]);
  const endBulk = () => { setBulk(null); setSelected([]); };

  const chips: [string, Partial<Filters>][] = [];
  if (filters.q) chips.push([`Search: ${filters.q}`, { q: "" }]);
  if (filters.owner) chips.push([`Auctioneer: ${people.find((p) => p.id === filters.owner)?.name}`, { owner: 0 }]);
  if (filters.status) chips.push([`Status: ${cards.find(([status]) => status === filters.status)?.[1]}`, { status: "" }]);
  if (filters.from) chips.push([`From: ${filters.from}`, { from: "" }]);
  if (filters.to) chips.push([`To: ${filters.to}`, { to: "" }]);
  if (filters.location) chips.push([`Location: ${filters.location}`, { location: "" }]);
  if (filters.category) chips.push([`Category: ${options.categories.find((c) => c.id === filters.category)?.name}`, { category: 0 }]);
  if (filters.lots) chips.push([lotNames[filters.lots], { lots: "" }]);
  if (filters.banner) chips.push([bannerNames[filters.banner], { banner: "" }]);
  if (filters.sort) chips.push([`Sort: ${sortNames[filters.sort]}`, { sort: "" }]);
  const advanced = chips.length - (filters.q ? 1 : 0);

  const badge = (row: AdminRow) => (
    <span className={`erp-badge capitalize ${["published", "upcoming", "live"].includes(row.state) ? "is-published" : ""}`}>{row.state}</span>
  );
  const tick = (row: AdminRow) => bulk && (
    <input type="checkbox" aria-label={row.title} disabled={!can(bulk, row)} checked={chosen.includes(row.id)} onChange={() => toggle(row.id)} />
  );
  const name = (row: AdminRow) => <Link href={`${base}/${row.id}`}>{row.title}</Link>;
  const rowActions = (row: AdminRow) => (
    <div className="erp-actions">
      <Link className="erp-icon" href={`${base}/${row.id}`} title="Preview and manage lots" aria-label="Preview"><Icon name="view" className="size-4" /></Link>
      {!["live", "completed", "cancelled"].includes(row.state) && (
        <Link className="erp-icon" href={`${base}/${row.id}/edit`} title="Edit" aria-label="Edit"><Icon name="edit" className="size-4" /></Link>
      )}
      {actionNames.filter((k) => can(k, row)).map((k) => (
        <button key={k} type="button" className={`erp-icon ${k === "publish" ? "is-ok" : k === "cancel" ? "is-danger" : ""}`} title={label[k]} aria-label={label[k]}
          onClick={() => setAsking({ action: k, ids: [row.id] })}>
          <Icon name={k === "publish" ? "check" : k === "cancel" ? "ban" : "power"} className="size-4" />
        </button>
      ))}
    </div>
  );

  return (
    <div className="erp-page">
      <div className="erp-head">
        <button type="button" className="erp-btn is-primary" onClick={() => setAdding(true)}>Create Auction</button>
      </div>
      <div className="erp-cards">
        {cards.map(([status, title, key]) => (
          <button key={key} type="button" aria-pressed={filters.status === status} className={`erp-card ${filters.status === status ? "is-active" : ""}`} onClick={() => go({ status })}>
            <span className="erp-card-title">{title}</span>
            <span className="erp-card-count">{counts[key] ?? 0}</span>
          </button>
        ))}
      </div>

      <div className="erp-bar">
        {bulk ? (
          <div className="erp-selection">
            <strong>{chosen.length} selected.</strong>
            <div className="erp-selection-actions">
              <button type="button" className="erp-link" onClick={() => setSelected(eligible)}>Select all eligible on this page</button>
              <button type="button" className="erp-btn is-primary" disabled={!chosen.length || busy} onClick={() => setAsking({ action: bulk, ids: chosen })}>
                {label[bulk]} ({chosen.length})
              </button>
              <button type="button" className="erp-btn" onClick={endBulk} disabled={busy}>Back</button>
            </div>
          </div>
        ) : (
          <div className="erp-picker" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setMenu(false); }}
            onKeyDown={(e) => { if (e.key === "Escape") setMenu(false); }}>
            <button type="button" className="erp-btn" aria-expanded={menu} disabled={!rows.length} onClick={() => setMenu(!menu)}>
              <Icon name="bulk" className="size-4" />Bulk actions<Icon name="down" className="size-4" />
            </button>
            {menu && (
              <div className="erp-menu" onMouseDown={(e) => e.preventDefault()}>
                {actionNames.map((action) => (
                  <button key={action} type="button" onClick={() => { setMenu(false); setBulk(action); }}>{label[action]}</button>
                ))}
              </div>
            )}
          </div>
        )}
        {/* Hidden, not removed, during a bulk action so the search box keeps its text. */}
        <div className="erp-bar-right" hidden={!!bulk} style={bulk ? { display: "none" } : undefined}>
          <AuctioneerPicker people={people} value={filters.owner} all="All Auctioneers" onChange={(owner) => go({ owner })} />
          <select aria-label="Status" className="erp-input" value={filters.status} onChange={(e) => go({ status: e.target.value })}>
            <option value="">All statuses</option>
            {cards.slice(1).map(([status, title]) => <option key={status} value={status}>{title}</option>)}
          </select>
          <div className="erp-search">
            <Icon name="search" className="size-4" />
            <input ref={search} type="search" className="erp-input" aria-label="Search auctions" placeholder="Title, auctioneer or location"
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
      {message && <p role="status" className="erp-note">{message}</p>}

      {!rows.length ? (
        <div className="erp-empty">
          <Icon name="auctions" className="size-10" />
          <p>{chips.length ? "No auctions match these filters." : "No auctions yet."}</p>
        </div>
      ) : (
        <>
          <div className="erp-table-wrap is-fit">
            <table className="erp-table">
              <thead>
                <tr>
                  {bulk && <th className="fit-no" />}
                  <th className="fit-no fit-md">#</th>
                  <th className="fit-title">Auction Title</th>
                  <th className="fit-md">Auctioneer</th>
                  <th className="fit-lg">Location</th>
                  <th className="fit-date fit-lg">Scheduled</th>
                  <th className="fit-num fit-lg">Lots</th>
                  <th className="fit-status">Status</th>
                  <th className="fit-act-4 is-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => (
                  <tr key={row.id}>
                    {bulk && <td className="is-narrow">{tick(row)}</td>}
                    <td className="is-narrow fit-md">{first + index + 1}</td>
                    <td><div className="erp-name" title={row.title}>{name(row)}</div></td>
                    <td className="fit-md" title={row.owner}>{row.owner}</td>
                    <td className="fit-lg" title={row.location}>{row.location}</td>
                    <td className="fit-lg">{row.date}</td>
                    <td className="fit-lg">{row.lots}</td>
                    <td>{badge(row)}</td>
                    <td>{rowActions(row)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="erp-mobile">
            {rows.map((row, index) => (
              <div key={row.id} className="erp-mcard">
                <div className="erp-mcard-top">
                  <div className="erp-name">{tick(row)}{name(row)}</div>
                  {badge(row)}
                </div>
                <p className="break-words text-muted">#{first + index + 1} · {row.owner} · {row.location} · {row.date} · Lots: {row.lots}</p>
                {rowActions(row)}
              </div>
            ))}
          </div>
        </>
      )}

      <div className="erp-pages">
        <div>
          <button type="button" className="erp-page-btn" disabled={filters.page <= 1} onClick={() => go({ page: filters.page - 1 })}>Prev</button>
          {Array.from({ length: last }, (_, i) => i + 1).filter((n) => Math.abs(n - filters.page) <= 2).map((n) => (
            <button key={n} type="button" className="erp-page-btn" aria-current={n === filters.page ? "page" : undefined} onClick={() => go({ page: n })}>{n}</button>
          ))}
          <button type="button" className="erp-page-btn" disabled={filters.page >= last} onClick={() => go({ page: filters.page + 1 })}>Next</button>
        </div>
        <div className="text-muted">
          <span>Total: {total} · Page {filters.page}/{last}</span>
          <select aria-label="Rows per page" value={filters.size} className="erp-page-btn" onChange={(e) => go({ size: Number(e.target.value) })}>
            {sizes.map((n) => <option key={n} value={n}>{n} / Page</option>)}
          </select>
        </div>
      </div>

      {panel && (
        <FilterPanel filters={filters} people={people} options={options} onClose={() => setPanel(false)}
          onApply={(next) => { setPanel(false); go(next); }} onClear={() => { setPanel(false); go(noAdvanced); }} />
      )}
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
