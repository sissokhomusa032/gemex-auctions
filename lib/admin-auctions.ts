import "server-only";
import type { RowDataPacket } from "mysql2/promise";
import { queryRows } from "./admin";
import { getPool } from "./db";

export const STATES = ["draft", "published", "upcoming", "live", "completed", "cancelled"] as const;
export type State = (typeof STATES)[number];
export const PAGE_SIZES = [50, 100, 250, 500];
export const DEFAULT_PAGE_SIZE = 100;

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

export type Filters = {
  q: string; owner: number; status: string; from: string; to: string; location: string; category: number;
  lots: string; banner: string; sort: string; page: number; size: number;
};

const sorts: Record<string, string> = {
  newest: "a.starts_at DESC", oldest: "a.starts_at ASC", created: "a.created_at DESC", title: "a.title ASC",
};

// The start of a day in East Africa Time (plus some whole days), or null if the text is not a real date.
export const day = (text: string, add = 0) => {
  const utc = new Date(`${text}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || Number.isNaN(utc.getTime()) || utc.toISOString().slice(0, 10) !== text) return null;
  return new Date(utc.getTime() + add * 86_400_000 - 3 * 3_600_000);
};

const hasLot = "EXISTS (SELECT 1 FROM auction_lots l WHERE l.auction_id = a.id AND l.deleted_at IS NULL";
const hasBanner = "EXISTS (SELECT 1 FROM media m WHERE m.auction_id = a.id AND m.kind = 'banner' AND m.deleted_at IS NULL)";
export const likeText = (text: string) => `%${text.replace(/[\\%_]/g, "\\$&")}%`;

export async function listAdminAuctions(f: Filters) {
  const where: string[] = [];
  const values: (string | number | Date)[] = [];
  if (f.q) {
    const like = likeText(f.q);
    where.push("(a.title LIKE ? OR u.full_name LIKE ? OR a.location LIKE ?)");
    values.push(like, like, like);
  }
  if (f.owner) { where.push("a.created_by = ?"); values.push(f.owner); }
  // Published includes the ones that are still upcoming.
  if (f.status === "published") where.push(`(${stateSql}) IN ('published','upcoming')`);
  else if ((STATES as readonly string[]).includes(f.status)) { where.push(`(${stateSql}) = ?`); values.push(f.status); }
  // The scheduled date, not the creation date. Both chosen days are included.
  const from = day(f.from);
  const end = day(f.to, 1);
  if (from) { where.push("a.starts_at >= ?"); values.push(from); }
  if (end) { where.push("a.starts_at < ?"); values.push(end); }
  if (f.location) { where.push("a.location LIKE ?"); values.push(likeText(f.location)); }
  if (f.category) { where.push(`${hasLot} AND l.category_id = ?)`); values.push(f.category); }
  if (f.lots === "with") where.push(`${hasLot})`);
  if (f.lots === "without") where.push(`NOT ${hasLot})`);
  if (f.banner === "with") where.push(hasBanner);
  if (f.banner === "without") where.push(`NOT ${hasBanner}`);
  const filter = where.length ? ` WHERE ${where.join(" AND ")}` : "";

  const pool = getPool();
  const [count] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total FROM auctions a JOIN users u ON u.id = a.created_by${filter}`, values);
  const total = Number(count[0].total);
  const page = Math.min(Math.max(1, f.page), Math.max(1, Math.ceil(total / f.size)));
  const [rows] = await pool.query<RowDataPacket[]>(
    `${base}${filter} ORDER BY ${sorts[f.sort] ?? sorts.newest}, a.id DESC LIMIT ? OFFSET ?`,
    [...values, f.size, (page - 1) * f.size]);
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

// The choices offered in the More Filters panel.
export async function listFilterOptions() {
  const [locations, categories] = await Promise.all([
    queryRows("SELECT DISTINCT location FROM auctions ORDER BY location LIMIT 200"),
    queryRows("SELECT id, name_en FROM auction_categories WHERE deleted_at IS NULL ORDER BY name_en"),
  ]);
  return {
    locations: locations.map((r) => String(r.location)),
    categories: categories.map((r) => ({ id: Number(r.id), name: String(r.name_en) })),
  };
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
