"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { changeAuctioneers, saveAuctioneer, type AuctioneerChange, type SaveAuctioneer } from "@/app/[lang]/admin/(panel)/auctioneers/actions";
import { Modal, SIZES, usePageSize } from "@/components/auctioneer/auction-table";
import { Icon } from "@/components/ui/icons";
import type { AuctioneerRow, AuctioneerStatus } from "@/lib/auctioneers";
import { printTable } from "@/lib/print";
import { clean, isValid, type Field } from "@/lib/validation";
import { downloadXlsx } from "@/lib/xlsx";
import "@/components/auctioneer/auction-table.css";

export type Row = Omit<AuctioneerRow, "created" | "verified" | "deactivated"> & { created: string; verified: string; deactivated: string };
type Action = "deactivate" | "restore";
type Filter = "all" | AuctioneerStatus;

const labels: Record<AuctioneerStatus, string> = { active: "Active", unverified: "Unverified", deactivated: "Deactivated" };
const actionLabels: Record<Action, string> = { deactivate: "Deactivate", restore: "Restore" };
const results: Record<AuctioneerChange, string> = {
  done: "Done.",
  partial: "Some auctioneers were not changed. One with an open live room cannot be deactivated.",
  failed: "It did not work. Try again.",
};
const errors: Record<Exclude<SaveAuctioneer, "ok">, string> = {
  name: "Enter the full name (at least 3 characters).",
  email: "Enter a valid email address.",
  phone: "Enter 10 digits starting with 0, for example 0756345282.",
  nida: "NIDA must have 20 digits.",
  password: "Use at least 8 characters with a capital letter, a small letter, a number and a symbol.",
  exists: "Another account already uses this email, phone number or NIDA number. Check deactivated auctioneers too.",
  missing: "This auctioneer can no longer be edited.",
  server: "We could not save. Try again.",
};
const fields: [Field, string, string][] = [
  ["name", "Full Name", "text"], ["email", "Email", "email"], ["phone", "Phone Number", "tel"], ["nida", "NIDA Number", "text"], ["password", "Password", "password"],
];
// An allowed action depends on whether the account is deactivated.
const allows = (action: Action, row: Row) => (action === "restore") === (row.status === "deactivated");

function AuctioneerForm({ row, onSaved }: { row: Row | null; onSaved: () => void }) {
  const [values, setValues] = useState<Record<Field, string>>({ name: row?.name ?? "", email: row?.email ?? "", phone: row?.phone ?? "", nida: row?.nida ?? "", password: "" });
  const [error, setError] = useState<Exclude<SaveAuctioneer, "ok"> | null>(null);
  const [show, setShow] = useState(false);
  const [busy, start] = useTransition();
  // The password is only set when the account is created.
  const shown = fields.filter(([name]) => !row || name !== "password");

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const bad = shown.find(([name]) => !isValid[name](clean[name](values[name])));
    if (bad) return setError(bad[0]);
    const data = new FormData(event.currentTarget);
    setError(null);
    start(async () => {
      const result = await saveAuctioneer(row?.id ?? 0, data).catch(() => "server" as const);
      if (result === "ok") onSaved();
      else setError(result);
    });
  };

  return (
    <form noValidate onSubmit={submit} className="grid gap-3">
      {shown.map(([name, label, type]) => (
        <label key={name} className="block text-sm font-semibold">
          {label}
          <input name={name} type={name === "password" && show ? "text" : type} value={values[name]} autoComplete={name === "password" ? "new-password" : "off"}
            inputMode={name === "phone" || name === "nida" ? "numeric" : undefined} placeholder={name === "phone" ? "0756345282" : undefined}
            onChange={(e) => { setValues({ ...values, [name]: e.target.value }); setError(null); }} aria-invalid={error === name || undefined} className="field mt-1 font-normal" />
        </label>
      ))}
      {!row && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Show password
        </label>
      )}
      {error && <p role="alert" className="text-sm text-danger">{errors[error]}</p>}
      <button type="submit" className="erp-btn is-primary justify-self-end" disabled={busy}>{row ? "Save changes" : "Create Auctioneer"}</button>
    </form>
  );
}

export function AuctioneerTable({ userId, rows }: { userId: number; rows: Row[] }) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<Filter>("all");
  const [page, setPage] = useState(1);
  const [size, setSize] = usePageSize(userId);
  const [menu, setMenu] = useState(false);
  const [bulk, setBulk] = useState<Action | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [asking, setAsking] = useState<{ action: Action; ids: number[] } | null>(null);
  const [message, setMessage] = useState<AuctioneerChange | null>(null);
  const [busy, start] = useTransition();
  // null: closed. row null: a new auctioneer.
  const [editing, setEditing] = useState<{ row: Row | null } | null>(null);
  const [preview, setPreview] = useState<Row | null>(null);

  const query = search.trim().toLowerCase();
  const found = rows.filter((row) =>
    (status === "all" || row.status === status) &&
    (!query || `${row.name} ${row.email} ${row.phone} ${row.nida}`.toLowerCase().includes(query)));
  const last = Math.max(1, Math.ceil(found.length / size));
  const current = Math.min(page, last);
  const first = (current - 1) * size;
  const shown = found.slice(first, first + size);

  const canSelect = (row: Row) => !!bulk && allows(bulk, row);
  const selectable = shown.filter(canSelect);
  const allShown = selectable.length > 0 && selectable.every((row) => selected.includes(row.id));
  const toggle = (id: number) => setSelected(selected.includes(id) ? selected.filter((n) => n !== id) : [...selected, id]);
  const toggleShown = () => setSelected(allShown
    ? selected.filter((id) => !selectable.some((row) => row.id === id))
    : [...new Set([...selected, ...selectable.map((row) => row.id)])]);

  const endBulk = () => { setBulk(null); setSelected([]); };
  const reset = () => { setPage(1); endBulk(); setMessage(null); };
  const choose = (next: Filter) => { setStatus(next); reset(); };
  const ask = (action: Action, ids: number[]) => { setMessage(null); setPreview(null); setAsking({ action, ids }); };
  const edit = (row: Row | null) => { setMessage(null); setPreview(null); setEditing({ row }); };
  const saved = () => { setEditing(null); setMessage("done"); router.refresh(); };
  const run = () => {
    if (!asking) return;
    const { action, ids } = asking;
    start(async () => {
      const result = await changeAuctioneers(action, ids).catch(() => "failed" as const);
      setAsking(null);
      setMessage(result);
      if (result !== "failed") {
        endBulk();
        router.refresh();
      }
    });
  };

  const headers = ["#", "Name", "Email", "Phone", "NIDA", "Status", "Date created"];
  const values = (row: Row, index: number) => [index + 1, row.name, row.email, row.phone, row.nida, labels[row.status], row.created];
  const exportExcel = () => downloadXlsx(`auctioneers-${new Date().toISOString().slice(0, 10)}.xlsx`, [headers, ...found.map(values)]);
  const print = () => printTable("Auctioneers", headers, found.map(values));

  const badge = (row: Row) => (
    <span className={`erp-badge ${row.status === "active" ? "is-published" : ""}`} style={row.status === "deactivated" ? { color: "#fff", background: "#b3261e" } : undefined}>{labels[row.status]}</span>
  );
  const tick = (row: Row) => bulk && (
    <input type="checkbox" aria-label={row.name} disabled={!canSelect(row)} checked={selected.includes(row.id)} onChange={() => toggle(row.id)} />
  );
  const name = (row: Row) => <button type="button" className="text-left hover:text-primary-strong" onClick={() => setPreview(row)}>{row.name}</button>;
  const actions = (row: Row) => (
    <div className="erp-actions">
      <button type="button" className="erp-icon" title="Preview" aria-label="Preview" onClick={() => setPreview(row)}><Icon name="view" className="size-4" /></button>
      {row.status === "deactivated" ? (
        <button type="button" className="erp-icon is-ok" title="Restore" aria-label="Restore" onClick={() => ask("restore", [row.id])}><Icon name="check" className="size-4" /></button>
      ) : (
        <>
          <button type="button" className="erp-icon" title="Edit" aria-label="Edit" onClick={() => edit(row)}><Icon name="edit" className="size-4" /></button>
          <button type="button" className="erp-icon is-danger" title="Deactivate" aria-label="Deactivate" onClick={() => ask("deactivate", [row.id])}><Icon name="trash" className="size-4" /></button>
        </>
      )}
    </div>
  );

  const cards: [Filter, string][] = [["all", "Total auctioneers"], ["active", "Active"], ["unverified", "Unverified"], ["deactivated", "Deactivated"]];

  return (
    <div className="erp-page">
      <div className="erp-head">
        <button type="button" className="erp-btn is-primary" onClick={() => edit(null)}>Create Auctioneer</button>
      </div>

      <div className="erp-cards">
        {cards.map(([key, label]) => (
          <button key={key} type="button" aria-pressed={status === key} className={`erp-card ${status === key ? "is-active" : ""}`} onClick={() => choose(key)}>
            <span className="erp-card-title">{label}</span>
            <span className="erp-card-count">{key === "all" ? rows.length : rows.filter((row) => row.status === key).length}</span>
          </button>
        ))}
      </div>

      <div className="erp-bar">
        {bulk ? (
          <div className="erp-selection">
            <strong>{selected.length} selected.</strong>
            <div className="erp-selection-actions">
              <button type="button" className="erp-link" onClick={() => setSelected(found.filter(canSelect).map((row) => row.id))}>Select all matching filters</button>
              {selected.length > 0 && <button type="button" className="erp-link" onClick={() => setSelected([])}>Clear selection</button>}
              <button type="button" className={`erp-btn ${bulk === "deactivate" ? "is-danger" : "is-primary"}`} disabled={!selected.length || busy} onClick={() => ask(bulk, selected)}>
                {actionLabels[bulk]}{selected.length ? ` (${selected.length})` : ""}
              </button>
              <button type="button" className="erp-btn" onClick={endBulk} disabled={busy}>Cancel</button>
            </div>
          </div>
        ) : (
          <>
            <div className="erp-picker" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setMenu(false); }}
              onKeyDown={(e) => { if (e.key === "Escape") setMenu(false); }}>
              <button type="button" className="erp-btn" aria-expanded={menu} disabled={!found.length} onClick={() => setMenu(!menu)}>
                <Icon name="bulk" className="size-4" />Bulk actions<Icon name="down" className="size-4" />
              </button>
              {menu && (
                <div className="erp-menu" onMouseDown={(e) => e.preventDefault()}>
                  <button type="button" className="text-danger" onClick={() => { setMenu(false); setBulk("deactivate"); }}><Icon name="trash" className="size-4" />Deactivate</button>
                  <button type="button" onClick={() => { setMenu(false); setBulk("restore"); }}><Icon name="check" className="size-4" />Restore</button>
                </div>
              )}
            </div>

            <div className="erp-bar-right">
              <select aria-label="Status" value={status} className="erp-input" onChange={(e) => choose(e.target.value as Filter)}>
                <option value="all">All statuses</option>
                {(Object.keys(labels) as AuctioneerStatus[]).map((key) => <option key={key} value={key}>{labels[key]}</option>)}
              </select>
              <div className="erp-search">
                <Icon name="search" className="size-4" />
                <input type="search" className="erp-input" aria-label="Search auctioneers" placeholder="Search auctioneers" value={search}
                  onChange={(e) => { setSearch(e.target.value); reset(); }} />
              </div>
              <span className="erp-sep" aria-hidden="true" />
              <button type="button" className="erp-btn erp-tool" title="Print" aria-label="Print" onClick={print} disabled={!found.length}>
                <Icon name="print" className="size-4" /><span>Print</span>
              </button>
              <button type="button" className="erp-btn erp-tool erp-excel" title="Excel" aria-label="Excel" onClick={exportExcel} disabled={!found.length}>
                <Icon name="sheet" className="size-4" /><span>Excel</span>
              </button>
            </div>
          </>
        )}
      </div>

      {message && <p role="status" className={`erp-note is-${message}`}>{results[message]}</p>}

      {!found.length ? (
        <div className="erp-empty">
          <Icon name="attendees" className="size-10" />
          <p>{rows.length ? "No auctioneers match your search." : "No auctioneers yet."}</p>
        </div>
      ) : (
        <>
          <div className="erp-table-wrap">
            <table className="erp-table">
              <thead>
                <tr>
                  {bulk && <th className="is-narrow"><input type="checkbox" aria-label="Select all" checked={allShown} disabled={!selectable.length} onChange={toggleShown} /></th>}
                  {headers.map((header) => <th key={header}>{header}</th>)}
                  <th className="is-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((row, index) => (
                  <tr key={row.id}>
                    {bulk && <td className="is-narrow">{tick(row)}</td>}
                    <td className="is-narrow">{first + index + 1}</td>
                    <td><div className="erp-name">{name(row)}</div></td>
                    <td className="break-all">{row.email}</td>
                    <td className="whitespace-nowrap">{row.phone || "—"}</td>
                    <td className="break-all">{row.nida || "—"}</td>
                    <td>{badge(row)}</td>
                    <td className="whitespace-nowrap">{row.created}</td>
                    <td>{actions(row)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="erp-mobile">
            {shown.map((row) => (
              <div key={row.id} className="erp-mcard">
                <div className="erp-mcard-top">
                  <div className="erp-name">{tick(row)}{name(row)}</div>
                  {badge(row)}
                </div>
                <p className="break-all text-muted">{row.email} · {row.phone || "—"} · {row.created}</p>
                {actions(row)}
              </div>
            ))}
          </div>

          <div className="erp-pages">
            <div>
              <button type="button" className="erp-page-btn" disabled={current <= 1} onClick={() => setPage(current - 1)}>Prev</button>
              {Array.from({ length: last }, (_, i) => i + 1).filter((n) => Math.abs(n - current) <= 2).map((n) => (
                <button key={n} type="button" className="erp-page-btn" aria-current={n === current ? "page" : undefined} onClick={() => setPage(n)}>{n}</button>
              ))}
              <button type="button" className="erp-page-btn" disabled={current >= last} onClick={() => setPage(current + 1)}>Next</button>
            </div>
            <div className="text-muted">
              <span>Total: {found.length} · Page {current}/{last}</span>
              <select aria-label="Rows per page" value={size} className="erp-page-btn" onChange={(e) => { setSize(Number(e.target.value)); setPage(1); }}>
                {SIZES.map((n) => <option key={n} value={n}>{n} / Page</option>)}
              </select>
            </div>
          </div>
        </>
      )}

      {editing && (
        <Modal onClose={() => setEditing(null)}>
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">{editing.row ? "Edit auctioneer" : "Create Auctioneer"}</h2>
            <button type="button" className="erp-btn" onClick={() => setEditing(null)}>Close</button>
          </div>
          <AuctioneerForm row={editing.row} onSaved={saved} />
        </Modal>
      )}

      {preview && (
        <Modal wide onClose={() => setPreview(null)}>
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="min-w-0 break-words text-lg font-semibold">{preview.name}</h2>
            <button type="button" className="erp-btn" onClick={() => setPreview(null)}>Close</button>
          </div>
          <dl className="grid gap-3 sm:grid-cols-2">
            {([
              ["Email", preview.email], ["Phone", preview.phone], ["NIDA", preview.nida], ["Status", labels[preview.status]],
              ["Date created", preview.created], ["Email verified", preview.verified], ["Deactivated", preview.deactivated], ["Auctions", preview.auctions],
            ] as const).map(([label, value]) => (
              <div key={label} className="rounded-md bg-surface p-3">
                <dt className="text-xs text-muted">{label}</dt>
                <dd className="break-all font-semibold">{value === "" ? "—" : value}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-4 flex justify-end gap-2">
            {preview.status === "deactivated" ? (
              <button type="button" className="erp-btn is-primary" onClick={() => ask("restore", [preview.id])}>Restore</button>
            ) : (
              <>
                <button type="button" className="erp-btn" onClick={() => edit(preview)}>Edit</button>
                <button type="button" className="erp-btn is-danger" onClick={() => ask("deactivate", [preview.id])}>Deactivate</button>
              </>
            )}
          </div>
        </Modal>
      )}

      {asking && (
        <Modal onClose={() => setAsking(null)}>
          <h2 className="text-lg font-semibold">{actionLabels[asking.action]}</h2>
          <p className="mt-3 text-sm text-muted">
            {asking.action === "deactivate" ? "Deactivate the chosen auctioneers? They are signed out and cannot log in. Their records are kept." : "Restore the chosen auctioneers?"} ({asking.ids.length})
          </p>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className="erp-btn" onClick={() => setAsking(null)} disabled={busy}>Cancel</button>
            <button type="button" className={`erp-btn ${asking.action === "deactivate" ? "is-danger" : "is-primary"}`} onClick={run} disabled={busy}>{actionLabels[asking.action]}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
