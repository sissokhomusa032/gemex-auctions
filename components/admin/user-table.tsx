"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { changeUsers, saveUser, type SaveUser, type UserAction as Action, type UserChange } from "@/app/[lang]/admin/(panel)/users/actions";
import { Modal, SIZES, usePageSize } from "@/components/auctioneer/auction-table";
import { Icon, PasswordEye, type IconName } from "@/components/ui/icons";
import type { Role, UserRow, UserStatus } from "@/lib/users";
import { printTable } from "@/lib/print";
import { clean, isValid, type Field } from "@/lib/validation";
import { downloadXlsx } from "@/lib/xlsx";
import "@/components/auctioneer/auction-table.css";

export type Row = Omit<UserRow, "created" | "verified" | "deactivated"> & { created: string; verified: string; deactivated: string };
type Filter = "all" | UserStatus;

const roleLabels: Record<Role, string> = { admin: "Admin", auctioneer: "Auctioneer", user: "User" };
const roleNames = Object.keys(roleLabels) as Role[];
const labels: Record<UserStatus, string> = { active: "Active", unverified: "Unverified", deactivated: "Deactivated" };
const actions: Record<Action, { label: string; icon: IconName; tone: string; question: string }> = {
  activate: { label: "Activate", icon: "power", tone: "is-ok", question: "Activate the chosen users? They can log in again." },
  deactivate: { label: "Deactivate", icon: "power", tone: "", question: "Deactivate the chosen users? They are signed out and cannot log in until activated." },
  verify: { label: "Verify", icon: "check", tone: "is-ok", question: "Mark the chosen users as verified? They will not need an email code." },
  reset: { label: "Reset password", icon: "key", tone: "", question: "Reset the password of the chosen users to Default@2026? They are signed out." },
  delete: { label: "Delete", icon: "trash", tone: "is-danger", question: "Delete the chosen users? This cannot be undone here." },
};
const actionNames = Object.keys(actions) as Action[];
const results: Record<UserChange, string> = {
  done: "Done.",
  partial: "Some users were not changed. You cannot change your own account here, or remove one with an open live room.",
  failed: "It did not work. Try again.",
};
const errors: Record<Exclude<SaveUser, "ok">, string> = {
  name: "Enter the full name (at least 3 characters).",
  email: "Enter a valid email address.",
  phone: "Enter 10 digits starting with 0, for example 0756345282.",
  nida: "NIDA must have 20 digits.",
  password: "Use at least 8 characters with a capital letter, a small letter, a number and a symbol.",
  exists: "Another account already uses this email, phone number or NIDA number. Deactivated and deleted accounts count too.",
  missing: "This user can no longer be edited.",
  server: "We could not save. Try again.",
};
const fields: [Field, string, string][] = [
  ["name", "Full Name", "text"], ["email", "Email", "email"], ["phone", "Phone Number", "tel"], ["nida", "NIDA Number", "text"], ["password", "Password", "password"],
];
const allows = (action: Action, row: Row, userId: number) =>
  row.id !== userId && (action === "delete" || (action === "activate" ? row.status === "deactivated" : action === "verify" ? row.status === "unverified" : row.status !== "deactivated"));

function UserForm({ row, self, onSaved }: { row: Row | null; self: boolean; onSaved: () => void }) {
  const [role, setRole] = useState<Role>(row?.role ?? "user");
  const [values, setValues] = useState<Record<Field, string>>({ name: row?.name ?? "", email: row?.email ?? "", phone: row?.phone ?? "", nida: row?.nida ?? "", password: "" });
  const [error, setError] = useState<Exclude<SaveUser, "ok"> | null>(null);
  const [show, setShow] = useState(false);
  const [busy, start] = useTransition();
  // The password is only set when the account is created.
  const shown = fields.filter(([name]) => !row || name !== "password");

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const bad = shown.find(([name]) => !(row && (name === "phone" || name === "nida") && !values[name]) && !isValid[name](clean[name](values[name])));
    if (bad) return setError(bad[0]);
    const data = new FormData(event.currentTarget);
    setError(null);
    start(async () => {
      const result = await saveUser(row?.id ?? 0, data).catch(() => "server" as const);
      if (result === "ok") onSaved();
      else setError(result);
    });
  };

  return (
    <form noValidate onSubmit={submit} className="grid gap-3">
      {shown.map(([name, label, type]) => (
        <div key={name} className="text-sm font-semibold">
          <label htmlFor={`auctioneer-${name}`}>{label}</label>
          <div className="relative mt-1">
            <input id={`auctioneer-${name}`} name={name} type={name === "password" && show ? "text" : type} value={values[name]} autoComplete={name === "password" ? "new-password" : "off"}
              inputMode={name === "phone" || name === "nida" ? "numeric" : undefined} maxLength={name === "phone" ? 10 : undefined}
              placeholder={name === "phone" ? "0756345282" : name === "email" ? "name@example.com" : undefined}
              onChange={(e) => { setValues({ ...values, [name]: name === "phone" ? e.target.value.replace(/\D/g, "") : e.target.value }); setError(null); }}
              aria-invalid={error === name || undefined} className={`field font-normal ${name === "password" ? "pr-12" : ""}`} />
            {name === "password" && <PasswordEye show={show} label={show ? "Hide password" : "Show password"} toggle={() => setShow(!show)} />}
          </div>
        </div>
      ))}
      <label className="block text-sm font-semibold">
        Role
        <select name="role" value={role} disabled={self} onChange={(e) => setRole(e.target.value as Role)} className="field mt-1 font-normal">
          {roleNames.map((key) => <option key={key} value={key}>{roleLabels[key]}</option>)}
        </select>
        {self && <input type="hidden" name="role" value={role} />}
      </label>
      {error && <p role="alert" className="text-sm text-danger">{errors[error]}</p>}
      <button type="submit" className="erp-btn is-primary justify-self-end" disabled={busy}>{row ? "Save changes" : "Add User"}</button>
    </form>
  );
}

export function UserTable({ userId, rows }: { userId: number; rows: Row[] }) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<Filter>("all");
  const [role, setRole] = useState<"all" | Role>("all");
  const [page, setPage] = useState(1);
  const [size, setSize] = usePageSize(userId);
  const [menu, setMenu] = useState(false);
  const [bulk, setBulk] = useState<Action | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [asking, setAsking] = useState<{ action: Action; ids: number[] } | null>(null);
  const [message, setMessage] = useState<UserChange | null>(null);
  const [busy, start] = useTransition();
  // null: closed. row null: a new auctioneer.
  const [editing, setEditing] = useState<{ row: Row | null } | null>(null);
  const [preview, setPreview] = useState<Row | null>(null);

  const query = search.trim().toLowerCase();
  const found = rows.filter((row) =>
    (status === "all" || row.status === status) &&
    (role === "all" || row.role === role) &&
    (!query || `${row.name} ${row.email} ${row.phone} ${row.nida}`.toLowerCase().includes(query)));
  const last = Math.max(1, Math.ceil(found.length / size));
  const current = Math.min(page, last);
  const first = (current - 1) * size;
  const shown = found.slice(first, first + size);

  const canSelect = (row: Row) => !!bulk && allows(bulk, row, userId);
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
      const result = await changeUsers(action, ids).catch(() => "failed" as const);
      setAsking(null);
      setMessage(result);
      if (result !== "failed") {
        endBulk();
        router.refresh();
      }
    });
  };

  const headers = ["#", "Name", "Email", "Phone", "NIDA", "Role", "Status", "Date created"];
  const values = (row: Row, index: number) => [index + 1, row.name, row.email, row.phone, row.nida, roleLabels[row.role], labels[row.status], row.created];
  const exportExcel = () => downloadXlsx(`users-${new Date().toISOString().slice(0, 10)}.xlsx`, [headers, ...found.map(values)]);
  const print = () => printTable("Users", headers, found.map(values));

  const badge = (row: Row) => (
    <span className={`erp-badge ${row.status === "active" ? "is-published" : ""}`} style={row.status === "deactivated" ? { color: "#fff", background: "#b3261e" } : undefined}>{labels[row.status]}</span>
  );
  const tick = (row: Row) => bulk && (
    <input type="checkbox" aria-label={row.name} disabled={!canSelect(row)} checked={selected.includes(row.id)} onChange={() => toggle(row.id)} />
  );
  const name = (row: Row) => <button type="button" className="text-left hover:text-primary-strong" onClick={() => setPreview(row)}>{row.name}</button>;
  const rowActions = (row: Row) => (
    <div className="erp-actions">
      <button type="button" className="erp-icon" title="Preview" aria-label="Preview" onClick={() => setPreview(row)}><Icon name="view" className="size-4" /></button>
      {row.status !== "deactivated" && <button type="button" className="erp-icon" title="Edit" aria-label="Edit" onClick={() => edit(row)}><Icon name="edit" className="size-4" /></button>}
      {actionNames.filter((action) => allows(action, row, userId)).map((action) => (
        <button key={action} type="button" className={`erp-icon ${actions[action].tone}`} title={actions[action].label} aria-label={actions[action].label} onClick={() => ask(action, [row.id])}>
          <Icon name={actions[action].icon} className="size-4" />
        </button>
      ))}
    </div>
  );

  const cards: [Filter, string][] = [["all", "Total users"], ["active", "Active"], ["unverified", "Unverified"], ["deactivated", "Deactivated"]];

  return (
    <div className="erp-page">
      <div className="erp-head">
        <button type="button" className="erp-btn is-primary" onClick={() => edit(null)}>Add User</button>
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
              <button type="button" className={`erp-btn ${bulk === "delete" ? "is-danger" : "is-primary"}`} disabled={!selected.length || busy} onClick={() => ask(bulk, selected)}>
                {actions[bulk].label}{selected.length ? ` (${selected.length})` : ""}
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
                  {actionNames.map((action) => (
                    <button key={action} type="button" className={action === "delete" ? "text-danger" : undefined} onClick={() => { setMenu(false); setBulk(action); }}>
                      <Icon name={actions[action].icon} className="size-4" />{actions[action].label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="erp-bar-right">
              <select aria-label="Role" value={role} className="erp-input" onChange={(e) => { setRole(e.target.value as "all" | Role); reset(); }}>
                <option value="all">All roles</option>
                {roleNames.map((key) => <option key={key} value={key}>{roleLabels[key]}</option>)}
              </select>
              <select aria-label="Status" value={status} className="erp-input" onChange={(e) => choose(e.target.value as Filter)}>
                <option value="all">All statuses</option>
                {(Object.keys(labels) as UserStatus[]).map((key) => <option key={key} value={key}>{labels[key]}</option>)}
              </select>
              <div className="erp-search">
                <Icon name="search" className="size-4" />
                <input type="search" className="erp-input" aria-label="Search users" placeholder="Search users" value={search}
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
          <p>{rows.length ? "No users match your search." : "No users yet."}</p>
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
                    <td>{roleLabels[row.role]}</td>
                    <td>{badge(row)}</td>
                    <td className="whitespace-nowrap">{row.created}</td>
                    <td>{rowActions(row)}</td>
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
                <p className="break-all text-muted">{row.email} · {row.phone || "—"} · {roleLabels[row.role]} · {row.created}</p>
                {rowActions(row)}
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
            <h2 className="text-lg font-semibold">{editing.row ? "Edit user" : "Add User"}</h2>
            <button type="button" className="erp-btn" onClick={() => setEditing(null)}>Close</button>
          </div>
          <UserForm row={editing.row} self={editing.row?.id === userId} onSaved={saved} />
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
              ["Email", preview.email], ["Phone", preview.phone], ["NIDA", preview.nida], ["Role", roleLabels[preview.role]], ["Status", labels[preview.status]],
              ["Date created", preview.created], ["Email verified", preview.verified], ["Deactivated", preview.deactivated], ["Auctions", preview.auctions],
            ] as const).map(([label, value]) => (
              <div key={label} className="rounded-md bg-surface p-3">
                <dt className="text-xs text-muted">{label}</dt>
                <dd className="break-all font-semibold">{value === "" ? "—" : value}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            {preview.status !== "deactivated" && <button type="button" className="erp-btn" onClick={() => edit(preview)}>Edit</button>}
            {actionNames.filter((action) => allows(action, preview, userId)).map((action) => (
              <button key={action} type="button" className={`erp-btn ${action === "delete" ? "is-danger" : ""}`} onClick={() => ask(action, [preview.id])}>{actions[action].label}</button>
            ))}
          </div>
        </Modal>
      )}

      {asking && (
        <Modal onClose={() => setAsking(null)}>
          <h2 className="text-lg font-semibold">{actions[asking.action].label}</h2>
          <p className="mt-3 text-sm text-muted">
            {actions[asking.action].question} ({asking.ids.length})
          </p>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className="erp-btn" onClick={() => setAsking(null)} disabled={busy}>Cancel</button>
            <button type="button" className={`erp-btn ${asking.action === "delete" ? "is-danger" : "is-primary"}`} onClick={run} disabled={busy}>{actions[asking.action].label}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
