"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useSyncExternalStore, useTransition } from "react";
import { changeAuctions, type ChangeResult } from "@/app/[lang]/auctioneer/actions";
import { AuctionForm } from "@/components/auctioneer/auction-form";
import { Icon } from "@/components/ui/icons";
import type { Dictionary } from "@/lib/i18n";
import { downloadXlsx } from "@/lib/xlsx";
import "./auction-table.css";

export type AuctionRow = { id: number; title: string; description: string; location: string; date: string; published: boolean; lots: number; bannerId: number | null; closed?: boolean };
type Props = { lang: string; userId: number; rows: AuctionRow[]; t: Dictionary["table"]; a: Dictionary["auctioneer"] };
type Action = "publish" | "delete";
type Status = "all" | "published" | "completed" | "draft";

// An auction whose live session has ended is completed, no longer just published.
const statusOf = (row: AuctionRow): Status => row.closed ? "completed" : row.published ? "published" : "draft";

const SIZES = [50, 100, 250, 500];
const DEFAULT_SIZE = 500;
const SIZE_EVENT = "gemex-page-size";

// The chosen page size is kept in this browser for each user, so it survives log out.
function usePageSize(userId: number) {
  const key = `gemex.pageSize.${userId}`;
  const size = useSyncExternalStore(
    (change) => {
      window.addEventListener(SIZE_EVENT, change);
      return () => window.removeEventListener(SIZE_EVENT, change);
    },
    () => {
      try {
        const saved = Number(localStorage.getItem(key));
        return SIZES.includes(saved) ? saved : DEFAULT_SIZE;
      } catch {
        return DEFAULT_SIZE;
      }
    },
    () => DEFAULT_SIZE,
  );
  const save = (value: number) => {
    try {
      localStorage.setItem(key, String(value));
    } catch {}
    window.dispatchEvent(new Event(SIZE_EVENT));
  };
  return [size, save] as const;
}

const html = (value: string | number) => String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function Modal({ onClose, children, wide }: { onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  return (
    <dialog ref={(node) => { if (node && !node.open) node.showModal(); }} onClose={onClose}
      className={`m-auto ${wide ? "w-[min(42rem,calc(100%-2rem))]" : "w-[min(27.5rem,calc(100%-2rem))]"} rounded-md border border-border bg-background p-5 text-foreground shadow-xl backdrop:bg-foreground/45`}>
      {children}
    </dialog>
  );
}

export function AuctionTable({ lang, userId, rows, t, a }: Props) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<Status>("all");
  const [page, setPage] = useState(1);
  const [size, setSize] = usePageSize(userId);
  const [menu, setMenu] = useState(false);
  // While a bulk action is chosen, the tick boxes are shown.
  const [bulk, setBulk] = useState<Action | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [asking, setAsking] = useState<{ action: Action; ids: number[] } | null>(null);
  const [message, setMessage] = useState<ChangeResult | null>(null);
  const [busy, start] = useTransition();
  // The new auction form opens on top of the list. A link with ?new=1 opens it too.
  const [adding, setAdding] = useState(false);
  const linked = useSearchParams().get("new") === "1";
  // Open the popup, then clean the address so it does not stay open on the next page.
  const [seenLink, setSeenLink] = useState(false);
  if (linked !== seenLink) {
    setSeenLink(linked);
    if (linked) setAdding(true);
  }
  useEffect(() => {
    if (linked) router.replace(`/${lang}/auctioneer/auctions`);
  }, [linked, lang, router]);
  const closeNew = () => setAdding(false);

  const query = search.trim().toLowerCase();
  const found = rows.filter((row) =>
    (status === "all" || statusOf(row) === status) &&
    (!query || `${row.title} ${row.location} ${row.date}`.toLowerCase().includes(query)));
  const last = Math.max(1, Math.ceil(found.length / size));
  const current = Math.min(page, last);
  const first = (current - 1) * size;
  const shown = found.slice(first, first + size);

  // Only drafts can be approved.
  const canSelect = (row: AuctionRow) => bulk !== "publish" || !row.published;
  const selectable = shown.filter(canSelect);
  const allShown = selectable.length > 0 && selectable.every((row) => selected.includes(row.id));
  const toggle = (id: number) => setSelected(selected.includes(id) ? selected.filter((n) => n !== id) : [...selected, id]);
  const toggleShown = () => setSelected(allShown
    ? selected.filter((id) => !selectable.some((row) => row.id === id))
    : [...new Set([...selected, ...selectable.map((row) => row.id)])]);

  const endBulk = () => { setBulk(null); setSelected([]); };
  // A new search or filter starts from page 1 with nothing selected.
  const reset = () => { setPage(1); endBulk(); setMessage(null); };
  const choose = (next: Status) => { setStatus(next); reset(); };
  const ask = (action: Action, ids: number[]) => { setMessage(null); setAsking({ action, ids }); };
  const run = () => {
    if (!asking) return;
    const { action, ids } = asking;
    start(async () => {
      const result = await changeAuctions(action, ids).catch(() => "failed" as const);
      setAsking(null);
      setMessage(result);
      if (result !== "failed") {
        endBulk();
        router.refresh();
      }
    });
  };

  const headers = ["#", a.name, a.location, a.date, t.lots, t.status];
  const completed = lang === "sw" ? "Umekamilika" : lang === "zh" ? "已完成" : "Completed";
  const state = (row: AuctionRow) => row.closed ? completed : row.published ? a.published : a.draft;
  const values = (row: AuctionRow, index: number) => [index + 1, row.title, row.location, row.date, row.lots, state(row)];

  // Excel and Print use every row that matches the filters, not only this page.
  const exportExcel = () => downloadXlsx(`auctions-${new Date().toISOString().slice(0, 10)}.xlsx`, [headers, ...found.map(values)]);
  const print = () => {
    const tab = window.open("", "_blank");
    if (!tab) return;
    const cells = (tag: string, row: (string | number)[]) => `<tr>${row.map((v) => `<${tag}>${html(v)}</${tag}>`).join("")}</tr>`;
    tab.document.write(`<!doctype html><meta charset="utf-8"><title>${html(a.title)}</title>
      <style>@page{size:landscape}body{font:12px Arial,sans-serif}table{width:100%;border-collapse:collapse}th,td{border:1px solid #ccd;padding:6px;text-align:left}th{background:#2f6f99;color:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}</style>
      <h1>GemEx Auctions: ${html(a.title)}</h1><table><thead>${cells("th", headers)}</thead><tbody>${found.map((row, i) => cells("td", values(row, i))).join("")}</tbody></table>`);
    tab.document.close();
    tab.focus();
    tab.print();
  };

  const badge = (row: AuctionRow) => <span className={`erp-badge ${row.published && !row.closed ? "is-published" : ""}`} style={row.published && !row.closed ? undefined : { color: "#fff", background: "#b3261e" }}>{state(row)}</span>;
  const thumb = (row: AuctionRow) => row.bannerId
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={`/api/media/${row.bannerId}`} alt="" className="erp-thumb" />
    : <span className="erp-thumb" />;
  const tick = (row: AuctionRow) => bulk && (
    <input type="checkbox" aria-label={row.title} disabled={!canSelect(row)} checked={selected.includes(row.id)} onChange={() => toggle(row.id)} />
  );
  const actions = (row: AuctionRow) => (
    <div className="erp-actions">
      <Link href={`/${lang}/auctioneer/${row.id}`} className="erp-icon" title={t.preview} aria-label={t.preview}><Icon name="view" className="size-4" /></Link>
      <Link href={`/${lang}/auctioneer/${row.id}`} className="erp-icon" title={t.manage} aria-label={t.manage}><Icon name="products" className="size-4" /></Link>
      <Link href={`/${lang}/auctioneer/${row.id}/edit`} className="erp-icon" title={t.edit} aria-label={t.edit}><Icon name="edit" className="size-4" /></Link>
      {!row.published && (
        <button type="button" className="erp-icon is-ok" title={t.publish} aria-label={t.publish} onClick={() => ask("publish", [row.id])}><Icon name="check" className="size-4" /></button>
      )}
      <button type="button" className="erp-icon is-danger" title={t.delete} aria-label={t.delete} onClick={() => ask("delete", [row.id])}><Icon name="trash" className="size-4" /></button>
    </div>
  );

  const cards: [Status, string, number][] = [
    ["all", t.allAuctions, rows.length],
    ["published", a.published, rows.filter((row) => statusOf(row) === "published").length],
    ["completed", completed, rows.filter((row) => statusOf(row) === "completed").length],
    ["draft", a.draft, rows.filter((row) => statusOf(row) === "draft").length],
  ];

  return (
    <div className="erp-page">
      <div className="erp-head">
        <button type="button" className="erp-btn is-primary" onClick={() => setAdding(true)}>{a.create}</button>
      </div>

      <div className="erp-cards">
        {cards.map(([key, label, count]) => (
          <button key={key} type="button" aria-pressed={status === key} className={`erp-card ${status === key ? "is-active" : ""}`} onClick={() => choose(key)}>
            <span className="erp-card-title">{label}</span>
            <span className={`erp-card-count ${key === "published" ? "text-success" : key === "draft" ? "text-muted" : ""}`}>{count}</span>
          </button>
        ))}
      </div>

      <div className="erp-bar">
        {bulk ? (
          <div className="erp-selection">
            <div>
              <strong>{selected.length} {t.selected}</strong>
              <small>{bulk === "publish" ? t.onlyDrafts : t.ticked}</small>
            </div>
            <div className="erp-selection-actions">
              <button type="button" className="erp-link" onClick={() => setSelected(found.filter(canSelect).map((row) => row.id))}>{t.selectMatching}</button>
              {selected.length > 0 && <button type="button" className="erp-link" onClick={() => setSelected([])}>{t.clearSelection}</button>}
              <button type="button" className={`erp-btn ${bulk === "delete" ? "is-danger" : "is-primary"}`} disabled={!selected.length || busy} onClick={() => ask(bulk, selected)}>
                {bulk === "delete" ? t.delete : t.publish}{selected.length ? ` (${selected.length})` : ""}
              </button>
              <button type="button" className="erp-btn" onClick={endBulk} disabled={busy}>{t.cancel}</button>
            </div>
          </div>
        ) : (
          <>
            <div className="erp-picker" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setMenu(false); }}
              onKeyDown={(e) => { if (e.key === "Escape") setMenu(false); }}>
              <button type="button" className="erp-btn" aria-expanded={menu} disabled={!found.length} onClick={() => setMenu(!menu)}>
                <Icon name="bulk" className="size-4" />{t.bulk}<Icon name="down" className="size-4" />
              </button>
              {menu && (
                <div className="erp-menu" onMouseDown={(e) => e.preventDefault()}>
                  <button type="button" onClick={() => { setMenu(false); setBulk("publish"); }}><Icon name="check" className="size-4" />{t.publish}</button>
                  <button type="button" className="text-danger" onClick={() => { setMenu(false); setBulk("delete"); }}><Icon name="trash" className="size-4" />{t.delete}</button>
                </div>
              )}
            </div>

            <div className="erp-bar-right">
              <select aria-label={t.status} value={status} className="erp-input" onChange={(e) => choose(e.target.value as Status)}>
                <option value="all">{t.all}</option>
                <option value="published">{a.published}</option>
                <option value="completed">{completed}</option>
                <option value="draft">{a.draft}</option>
              </select>
              <div className="erp-search">
                <Icon name="search" className="size-4" />
                <input type="search" className="erp-input" aria-label={t.search} placeholder={t.search} value={search}
                  onChange={(e) => { setSearch(e.target.value); reset(); }} />
              </div>
              <span className="erp-sep" aria-hidden="true" />
              <button type="button" className="erp-btn erp-tool" title={t.print} aria-label={t.print} onClick={print} disabled={!found.length}>
                <Icon name="print" className="size-4" /><span>{t.print}</span>
              </button>
              <button type="button" className="erp-btn erp-tool erp-excel" title="Excel" aria-label="Excel" onClick={exportExcel} disabled={!found.length}>
                <Icon name="sheet" className="size-4" /><span>Excel</span>
              </button>
            </div>
          </>
        )}
      </div>

      {message && <p role="status" className={`erp-note is-${message}`}>{t[message]}</p>}

      {!found.length ? (
        <div className="erp-empty">
          <Icon name="auctions" className="size-10" />
          <p>{rows.length ? t.noMatch : a.empty}</p>
          {!rows.length && <button type="button" className="erp-btn is-primary" onClick={() => setAdding(true)}>{a.create}</button>}
        </div>
      ) : (
        <>
          <div className="erp-table-wrap">
            <table className="erp-table">
              <thead>
                <tr>
                  {bulk && <th className="is-narrow"><input type="checkbox" aria-label={t.selectAll} checked={allShown} disabled={!selectable.length} onChange={toggleShown} /></th>}
                  {headers.map((header) => <th key={header}>{header}</th>)}
                  <th className="is-right">{t.actions}</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((row, index) => (
                  <tr key={row.id}>
                    {bulk && <td className="is-narrow">{tick(row)}</td>}
                    <td className="is-narrow">{first + index + 1}</td>
                    <td>
                      <div className="erp-name">{thumb(row)}<Link href={`/${lang}/auctioneer/${row.id}`}>{row.title}</Link></div>
                    </td>
                    <td className="break-words">{row.location}</td>
                    <td className="whitespace-nowrap">{row.date}</td>
                    <td>{row.lots}</td>
                    <td>{badge(row)}</td>
                    <td>{actions(row)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="erp-mobile">
            {shown.map((row, index) => (
              <div key={row.id} className="erp-mcard">
                <div className="erp-mcard-top">
                  <div className="erp-name">{tick(row)}{thumb(row)}<Link href={`/${lang}/auctioneer/${row.id}`}>{row.title}</Link></div>
                  {badge(row)}
                </div>
                <p className="break-words text-muted">#{first + index + 1} · {row.location} · {row.date} · {t.lots}: {row.lots}</p>
                {actions(row)}
              </div>
            ))}
          </div>

          <div className="erp-pages">
            <div>
              <button type="button" className="erp-page-btn" disabled={current <= 1} onClick={() => setPage(current - 1)}>{t.prev}</button>
              {Array.from({ length: last }, (_, i) => i + 1).filter((n) => Math.abs(n - current) <= 2).map((n) => (
                <button key={n} type="button" className="erp-page-btn" aria-current={n === current ? "page" : undefined} onClick={() => setPage(n)}>{n}</button>
              ))}
              <button type="button" className="erp-page-btn" disabled={current >= last} onClick={() => setPage(current + 1)}>{t.next}</button>
            </div>
            <div className="text-muted">
              <span>{t.total}: {found.length} · {t.page} {current}/{last}</span>
              <select aria-label={t.perPage} value={size} className="erp-page-btn" onChange={(e) => { setSize(Number(e.target.value)); setPage(1); }}>
                {SIZES.map((n) => <option key={n} value={n}>{n} / {t.page}</option>)}
              </select>
            </div>
          </div>
        </>
      )}

      {adding && (
        <Modal wide onClose={closeNew}>
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">{a.create}</h2>
            <button type="button" className="erp-btn" onClick={closeNew}>{t.close}</button>
          </div>
          <AuctionForm lang={lang} id={0} bannerId={null} initial={{ title: "", description: "", location: "", date: "", time: "" }} t={a} onSaved={() => setAdding(false)} />
        </Modal>
      )}

      {asking && (
        <Modal onClose={() => setAsking(null)}>
          <h2 className="text-lg font-semibold">{asking.action === "delete" ? t.delete : t.publish}</h2>
          <p className="mt-3 text-sm text-muted">{asking.action === "delete" ? t.confirmDelete : t.confirmPublish} ({asking.ids.length})</p>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className="erp-btn" onClick={() => setAsking(null)} disabled={busy}>{t.cancel}</button>
            <button type="button" className={`erp-btn ${asking.action === "delete" ? "is-danger" : "is-primary"}`} onClick={run} disabled={busy}>
              {asking.action === "delete" ? t.delete : t.publish}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
