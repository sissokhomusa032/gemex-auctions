import "server-only";
import type { RowDataPacket } from "mysql2/promise";
import { queryRows } from "./admin";
import { getPool } from "./db";

export const STATES = ["draft", "published", "upcoming", "live", "completed", "cancelled"] as const;
export type State = (typeof STATES)[number];
export const PAGE_SIZE = 25;

// Cancelled means soft deleted, which is how the app already cancels an auction.
const session = (list: string) => `EXISTS (SELECT 1 FROM live_sessions s WHERE s.auction_id = a.id AND s.status IN (${list}) AND s.deleted_at IS NULL)`;
const stateSql = `CASE WHEN a.deleted_at IS NOT NULL THEN 'cancelled' WHEN ${session("'completed'")} THEN 'completed'
  WHEN ${session("'live','paused'")} THEN 'live' WHEN a.published_at IS NULL THEN 'draft'
  WHEN a.starts_at > UTC_TIMESTAMP() THEN 'upcoming' ELSE 'published' END`;

const base = `SELECT a.id, a.title, a.description, a.location, a.starts_at, a.created_at, a.created_by AS owner_id,
  u.full_name AS owner, u.role AS owner_role, ${stateSql} AS state,
  ${session("'ready','live','paused'")} AS room_open,
  EXISTS (SELECT 1 FROM live_sessions s WHERE s.auction_id = a.id AND s.deleted_at IS NULL) AS has_sessions,
  (SELECT MAX(m.id) FROM media m WHERE m.auction_id = a.id AND m.kind = 'banner' AND m.deleted_at IS NULL) AS banner_id,
  (SELECT COUNT(*) FROM auction_lots l WHERE l.auction_id = a.id AND l.deleted_at IS NULL) AS lots
  FROM auctions a JOIN users u ON u.id = a.created_by`;

const toRow = (r: RowDataPacket) => ({
  id: Number(r.id), title: String(r.title), description: String(r.description), location: String(r.location),
  startsAt: r.starts_at as Date, createdAt: r.created_at as Date, ownerId: Number(r.owner_id),
  owner: String(r.owner), ownerRole: String(r.owner_role), state: r.state as State,
  roomOpen: Boolean(r.room_open), hasSessions: Boolean(r.has_sessions),
  bannerId: r.banner_id ? Number(r.banner_id) : null, lots: Number(r.lots),
});

export type Filters = { q: string; owner: number; status: string; from: string; to: string; sort: string; page: number };

const sorts: Record<string, string> = {
  newest: "a.starts_at DESC", oldest: "a.starts_at ASC", created: "a.created_at DESC", title: "a.title ASC",
};

// A day in East Africa Time, or null if the text is not a date.
const day = (text: string, time: string) => {
  const date = new Date(`${text}T${time}+03:00`);
  return Number.isNaN(date.getTime()) ? null : date;
};

export async function listAdminAuctions(f: Filters) {
  const where: string[] = [];
  const values: (string | number | Date)[] = [];
  if (f.q) {
    const like = `%${f.q.replace(/[\\%_]/g, "\\$&")}%`;
    where.push("(a.title LIKE ? OR u.full_name LIKE ? OR a.location LIKE ?)");
    values.push(like, like, like);
  }
  if (f.owner) { where.push("a.created_by = ?"); values.push(f.owner); }
  // Published includes the ones that are still upcoming.
  if (f.status === "published") where.push(`(${stateSql}) IN ('published','upcoming')`);
  else if ((STATES as readonly string[]).includes(f.status)) { where.push(`(${stateSql}) = ?`); values.push(f.status); }
  const from = day(f.from, "00:00:00");
  const to = day(f.to, "23:59:59");
  if (from) { where.push("a.starts_at >= ?"); values.push(from); }
  if (to) { where.push("a.starts_at <= ?"); values.push(to); }
  const filter = where.length ? ` WHERE ${where.join(" AND ")}` : "";

  const pool = getPool();
  const [count] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total FROM auctions a JOIN users u ON u.id = a.created_by${filter}`, values);
  const total = Number(count[0].total);
  const page = Math.min(Math.max(1, f.page), Math.max(1, Math.ceil(total / PAGE_SIZE)));
  const [rows] = await pool.query<RowDataPacket[]>(
    `${base}${filter} ORDER BY ${sorts[f.sort] ?? sorts.newest}, a.id DESC LIMIT ? OFFSET ?`,
    [...values, PAGE_SIZE, (page - 1) * PAGE_SIZE]);
  return { rows: rows.map(toRow), total, page };
}

export async function countStates() {
  // Counted from a subquery, so the status rules do not clash with MySQL's ONLY_FULL_GROUP_BY.
  const rows = await queryRows(`SELECT state, COUNT(*) AS total FROM (SELECT ${stateSql} AS state FROM auctions a) s GROUP BY state`);
  const n = Object.fromEntries(rows.map((r) => [r.state, Number(r.total)])) as Partial<Record<State, number>>;
  const all = rows.reduce((sum, r) => sum + Number(r.total), 0);
  return { ...n, published: (n.published ?? 0) + (n.upcoming ?? 0), all };
}

export async function listAuctioneers() {
  const rows = await queryRows("SELECT id, full_name FROM users WHERE role = 'auctioneer' AND deleted_at IS NULL ORDER BY full_name");
  return rows.map((r) => ({ id: Number(r.id), name: String(r.full_name) }));
}

export async function getAdminAuction(id: number) {
  const [row] = await queryRows(`${base} WHERE a.id = ?`, [id]);
  return row ? toRow(row) : null;
}

// created_by is the assigned auctioneer: it decides whose pages show the auction.
// The caller checks the administrator, the new auctioneer and that there is no live history.
export async function assignAuction(id: number, ownerId: number, adminId: number) {
  await getPool().execute(
    "UPDATE auctions SET created_by = ?, updated_by = ? WHERE id = ? AND deleted_at IS NULL", [ownerId, adminId, id]);
}

// A lot with bids keeps its prices and cannot be removed.
export async function lotHasBids(lotId: number) {
  const rows = await queryRows(
    "SELECT 1 FROM live_bids WHERE lot_id = ? UNION ALL SELECT 1 FROM live_lot_results WHERE lot_id = ? LIMIT 1", [lotId, lotId]);
  return rows.length > 0;
}

export async function lotStates(auctionId: number) {
  const rows = await queryRows(
    `SELECT lot_id, status, outcome FROM live_lot_rounds WHERE auction_id = ? AND lot_id IS NOT NULL AND deleted_at IS NULL ORDER BY id`, [auctionId]);
  return new Map(rows.map((r) => [Number(r.lot_id), String(r.outcome ?? (r.status === "open" ? "bidding open" : "closed"))]));
}
