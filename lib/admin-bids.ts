import "server-only";
import type { RowDataPacket } from "mysql2/promise";
import { day, likeText, PAGE_SIZES, DEFAULT_PAGE_SIZE } from "./admin-auctions";
import { shared } from "./cache";
import { getPool, getReadPool } from "./db";
import { validAmount } from "./money";

// Read-only. Every caller must have checked that the user is an admin.
// Accepted bids live in live_bids; refused attempts live in live_bid_requests. Nothing here writes to either.
export { PAGE_SIZES, DEFAULT_PAGE_SIZE };
export const EXPORT_LIMIT = 100_000;

export type BidStatus = "accepted" | "rejected";
export type BidFilters = {
  q: string; auction: number; owner: number; lot: string; status: "" | BidStatus; from: string; to: string;
  min: string; max: string; bidder: number; page: number; size: number;
};
export type BidRow = {
  ref: string; status: BidStatus; id: number; auctionId: number; auction: string; auctioneer: string;
  lotNumber: string; lot: string; bidderId: number; bidder: string; email: string; phone: string;
  amount: string; previous: string | null; minimum: string | null; reason: string | null;
  sessionId: number; roundId: number; roundStatus: string; outcome: string | null; openedAt: string | null; closedAt: string | null;
  at: string; winner: boolean;
};

type Value = string | number | Date;

export function parseBidFilters(get: (name: string) => string): BidFilters {
  const text = (name: string) => get(name).slice(0, 150).trim();
  const number = (name: string) => { const n = Number(text(name)); return Number.isSafeInteger(n) && n > 0 ? n : 0; };
  const date = (name: string) => (day(text(name)) ? text(name) : "");
  const amount = (name: string) => (validAmount(text(name)) ? text(name) : "");
  const status = text("status");
  return {
    q: text("q"), auction: number("auction"), owner: number("owner"),
    lot: /^[lm][1-9]\d{0,14}$/.test(text("lot")) ? text("lot") : "",
    status: status === "accepted" || status === "rejected" ? status : "",
    from: date("from"), to: date("to"), min: amount("min"), max: amount("max"), bidder: number("bidder"),
    page: number("page") || 1,
    size: PAGE_SIZES.includes(number("size")) ? number("size") : DEFAULT_PAGE_SIZE,
  };
}

const ref = (status: BidStatus, id: number) => `${status === "accepted" ? "BID" : "REJ"}-${String(id).padStart(6, "0")}`;
export function parseRef(text: string): { status: BidStatus; id: number } | null {
  const match = /^(BID|REJ)-0*([1-9]\d{0,14})$/i.exec(text.trim());
  return match ? { status: match[1].toUpperCase() === "BID" ? "accepted" : "rejected", id: Number(match[2]) } : null;
}

// Both tables use the alias x, so one set of filters serves both.
const source: Record<BidStatus, { table: string; where: string }> = {
  accepted: { table: "live_bids x", where: "x.deleted_at IS NULL" },
  rejected: { table: "live_bid_requests x", where: "x.deleted_at IS NULL AND x.outcome = 'rejected'" },
};
const joins = `LEFT JOIN live_lot_rounds r ON r.id = x.round_id
  LEFT JOIN auctions a ON a.id = x.auction_id
  LEFT JOIN users o ON o.id = a.created_by
  LEFT JOIN users u ON u.id = x.user_id
  LEFT JOIN auction_lots l ON l.id = r.lot_id
  LEFT JOIN live_manual_lots m ON m.id = r.manual_lot_id`;

function conditions(f: BidFilters) {
  const where: string[] = [];
  const values: Value[] = [];
  const add = (sql: string, ...v: Value[]) => { where.push(sql); values.push(...v); };
  let only: BidStatus | "" = f.status;
  if (f.q) {
    const found = parseRef(f.q);
    if (found) {
      add("x.id = ?", found.id);
      only = only && only !== found.status ? only : found.status;
      // A reference of one kind never matches the other status.
      if (f.status && f.status !== found.status) where.push("1 = 0");
    } else {
      const like = likeText(f.q);
      add("(u.full_name LIKE ? OR a.title LIKE ? OR l.name LIKE ? OR m.lot_number LIKE ?)", like, like, like, like);
    }
  }
  if (f.auction) add("x.auction_id = ?", f.auction);
  if (f.owner) add("a.created_by = ?", f.owner);
  if (f.lot) add(f.lot.startsWith("m") ? "r.manual_lot_id = ?" : "r.lot_id = ?", Number(f.lot.slice(1)));
  if (f.bidder) add("x.user_id = ?", f.bidder);
  const from = day(f.from);
  const end = day(f.to, 1);
  if (from) add("x.created_at >= ?", from);
  if (end) add("x.created_at < ?", end);
  // CAST keeps the comparison in exact decimals.
  if (f.min) add("x.amount >= CAST(? AS DECIMAL(15,2))", f.min);
  if (f.max) add("x.amount <= CAST(? AS DECIMAL(15,2))", f.max);
  const statuses: BidStatus[] = only ? [only] : ["accepted", "rejected"];
  return { statuses, where: where.map((w) => ` AND ${w}`).join(""), values };
}

const query = async (sql: string, values: Value[] = []) => (await getPool().query<RowDataPacket[]>(sql, values))[0];

async function count(f: BidFilters) {
  const c = conditions(f);
  const totals = await Promise.all(c.statuses.map(async (status) => {
    const [row] = await query(
      `SELECT COUNT(*) AS n FROM ${source[status].table} ${joins} WHERE ${source[status].where}${c.where}`, c.values);
    return Number(row.n);
  }));
  return totals.reduce((sum, n) => sum + n, 0);
}

// Newest first. Only keys are sorted; the full columns are read for the chosen page alone.
async function keys(f: BidFilters, limit: number, offset: number) {
  const c = conditions(f);
  // Parentheses are required for per-branch ORDER BY/LIMIT inside a MySQL UNION ALL.
  const branch = (status: BidStatus, paren: boolean, rowLimit: number, rowOffset: number) =>
    `${paren ? "(" : ""}SELECT '${status}' AS status, x.id, x.created_at FROM ${source[status].table} ${joins}
      WHERE ${source[status].where}${c.where} ORDER BY x.created_at DESC, x.id DESC LIMIT ${rowLimit}${rowOffset ? ` OFFSET ${rowOffset}` : ""}${paren ? ")" : ""}`;
  const sql = c.statuses.length === 1
    ? branch(c.statuses[0], false, limit, offset)
    : `${c.statuses.map((s) => branch(s, true, limit + offset, 0)).join(" UNION ALL ")} ORDER BY created_at DESC, id DESC, status LIMIT ${limit} OFFSET ${offset}`;
  const rows = await query(sql, c.statuses.flatMap(() => c.values));
  return rows.map((r) => ({ status: r.status as BidStatus, id: Number(r.id) }));
}

const iso = (v: Date | null) => (v ? new Date(v).toISOString() : null);
const money = (v: unknown) => (v === null || v === undefined ? null : String(v));

async function read(status: BidStatus, ids: number[]): Promise<BidRow[]> {
  if (!ids.length) return [];
  // Accepted amounts only rise inside a round, so the previous highest is the largest smaller amount.
  const previous = status === "accepted"
    ? "(SELECT MAX(p.amount) FROM live_bids p WHERE p.round_id = x.round_id AND p.amount < x.amount AND p.deleted_at IS NULL)"
    // A "moved" refusal was quoted from a different round, so its figures do not describe this one.
    : "IF(x.reason = 'moved', NULL, x.highest_amount)";
  const inner = `SELECT x.id, x.auction_id, x.user_id, x.round_id, x.amount, x.created_at, ${previous} AS previous,
    ${status === "accepted" ? "NULL" : "x.reason"} AS reason, ${status === "accepted" ? "NULL" : "IF(x.reason = 'moved', NULL, x.next_amount)"} AS quoted,
    ${status === "accepted" ? "EXISTS (SELECT 1 FROM live_lot_results w WHERE w.bid_id = x.id AND w.deleted_at IS NULL)" : "0"} AS winner,
    a.title, o.full_name AS auctioneer, u.full_name AS bidder, u.email, u.phone,
    r.session_id, r.status AS round_status, r.outcome, r.opened_at, r.closed_at,
    COALESCE(l.starting_price, m.starting_price) AS start, COALESCE(l.bid_increment, m.bid_increment) AS step,
    COALESCE(l.name, CONCAT('Manual lot ', m.lot_number)) AS lot_name,
    COALESCE(m.lot_number, (SELECT LPAD(COUNT(*), 3, '0') FROM auction_lots n
      WHERE n.auction_id = l.auction_id AND n.deleted_at IS NULL AND n.id <= l.id)) AS lot_number
    FROM ${source[status].table} ${joins}
    WHERE ${source[status].where} AND x.id IN (?)`;
  const minimum = status === "accepted" ? "IF(t.previous IS NULL, t.start, t.previous + t.step)" : "t.quoted";
  const rows = await query(`SELECT t.*, ${minimum} AS minimum FROM (${inner}) t`, [ids] as unknown as Value[]);
  return rows.map((r) => ({
    ref: ref(status, Number(r.id)), status, id: Number(r.id), auctionId: Number(r.auction_id),
    auction: String(r.title ?? "—"), auctioneer: String(r.auctioneer ?? "—"),
    lotNumber: String(r.lot_number ?? "—"), lot: String(r.lot_name ?? "—"),
    bidderId: Number(r.user_id), bidder: String(r.bidder ?? "—"), email: String(r.email ?? ""), phone: String(r.phone ?? ""),
    amount: String(r.amount), previous: money(r.previous), minimum: money(r.minimum),
    reason: r.reason ? String(r.reason) : null, sessionId: Number(r.session_id ?? 0), roundId: Number(r.round_id),
    roundStatus: String(r.round_status ?? "—"), outcome: r.outcome ? String(r.outcome) : null,
    openedAt: iso(r.opened_at), closedAt: iso(r.closed_at), at: iso(r.created_at) ?? "", winner: Boolean(Number(r.winner)),
  }));
}

async function hydrate(found: { status: BidStatus; id: number }[]) {
  const ids = (status: BidStatus) => found.filter((k) => k.status === status).map((k) => k.id);
  const rows = (await Promise.all([read("accepted", ids("accepted")), read("rejected", ids("rejected"))])).flat();
  const byRef = new Map(rows.map((r) => [r.ref, r]));
  return found.flatMap((k) => byRef.get(ref(k.status, k.id)) ?? []);
}

export async function listBids(f: BidFilters) {
  const total = await count(f);
  const page = Math.min(Math.max(1, f.page), Math.max(1, Math.ceil(total / f.size)));
  const rows = await hydrate(await keys(f, f.size, (page - 1) * f.size));
  return { rows, total, page };
}

// null means the selection is too large to export in one file.
export async function exportBids(f: BidFilters) {
  if ((await count(f)) > EXPORT_LIMIT) return null;
  const found = await keys(f, EXPORT_LIMIT, 0);
  const rows: BidRow[] = [];
  for (let i = 0; i < found.length; i += 2000) rows.push(...await hydrate(found.slice(i, i + 2000)));
  return rows;
}

export async function bidDetail(text: string) {
  const key = parseRef(text);
  if (!key) return null;
  const [bid] = await read(key.status, [key.id]);
  if (!bid) return null;
  const history = await query(
    `SELECT 'accepted' AS status, b.id, b.amount, b.created_at, NULL AS reason, u.full_name
       FROM live_bids b JOIN users u ON u.id = b.user_id WHERE b.round_id = ? AND b.deleted_at IS NULL
     UNION ALL
     SELECT 'rejected', q.id, q.amount, q.created_at, q.reason, u.full_name
       FROM live_bid_requests q JOIN users u ON u.id = q.user_id
       WHERE q.round_id = ? AND q.outcome = 'rejected' AND q.deleted_at IS NULL
     ORDER BY created_at DESC, id DESC LIMIT 100`, [bid.roundId, bid.roundId]);
  return {
    bid,
    history: history.map((h) => ({
      ref: ref(h.status as BidStatus, Number(h.id)), status: h.status as BidStatus, bidder: String(h.full_name),
      amount: String(h.amount), at: iso(h.created_at) ?? "", reason: h.reason ? String(h.reason) : null,
    })),
  };
}
export type BidDetail = NonNullable<Awaited<ReturnType<typeof bidDetail>>>;

// A bid is only taken for the lot on stage, so an open round for any other lot is not accepting.
const onStage = "(s.presented_manual_id = r.manual_lot_id OR s.presented_lot_id = r.lot_id)";

export async function bidSummary() {
  const [[accepted], [rejected], [active]] = await Promise.all([
    query("SELECT COUNT(*) AS n, COALESCE(SUM(amount), 0) AS value FROM live_bids WHERE deleted_at IS NULL"),
    query("SELECT COUNT(*) AS n FROM live_bid_requests WHERE outcome = 'rejected' AND deleted_at IS NULL"),
    query(`SELECT COUNT(*) AS n FROM live_lot_rounds r
      JOIN live_sessions s ON s.id = r.session_id AND s.deleted_at IS NULL AND s.status = 'live'
      JOIN auctions a ON a.id = r.auction_id AND a.deleted_at IS NULL AND a.published_at IS NOT NULL
      WHERE r.status = 'open' AND r.deleted_at IS NULL AND ${onStage}`),
  ]);
  return {
    total: Number(accepted.n) + Number(rejected.n), accepted: Number(accepted.n),
    rejected: Number(rejected.n), activeRounds: Number(active.n), value: String(accepted.value),
  };
}

// One cheap shared read for all admin tabs; changes on any accepted/refused bid or stage/round change.
export function changeMark(): Promise<string> {
  return shared("admin-bids-mark", async () => {
    const [[row]] = await getReadPool().query<RowDataPacket[]>(
      `SELECT (SELECT COALESCE(MAX(id), 0) FROM live_bids) AS bid,
        (SELECT COALESCE(MAX(id), 0) FROM live_bid_requests) AS request,
        (SELECT COALESCE(MAX(id), 0) FROM live_lot_rounds) AS round,
        (SELECT COALESCE(MAX(state_version), 0) FROM live_sessions) AS version`);
    return `${row.bid ?? 0}:${row.request ?? 0}:${row.round ?? 0}:${row.version ?? 0}`;
  }, 800);
}

export async function liveRounds() {
  const [rounds, mark] = await Promise.all([
    query(`SELECT r.id, r.session_id, s.status AS session_status, ${onStage} AS on_stage, a.title, a.published_at, o.full_name AS auctioneer,
        r.bid_count, r.highest_amount,
        COALESCE(r.next_amount, l.starting_price, m.starting_price) AS next_amount, u.full_name AS leader,
        COALESCE(l.name, CONCAT('Manual lot ', m.lot_number)) AS lot_name
      FROM live_lot_rounds r
      JOIN live_sessions s ON s.id = r.session_id AND s.deleted_at IS NULL AND s.status IN ('live','paused')
      JOIN auctions a ON a.id = r.auction_id AND a.deleted_at IS NULL
      JOIN users o ON o.id = a.created_by
      LEFT JOIN users u ON u.id = r.highest_user_id
      LEFT JOIN auction_lots l ON l.id = r.lot_id
      LEFT JOIN live_manual_lots m ON m.id = r.manual_lot_id
      WHERE r.status = 'open' AND r.deleted_at IS NULL ORDER BY r.opened_at DESC LIMIT 100`),
    changeMark(),
  ]);
  return {
    // Changes whenever a bid, refused attempt or round/status changes, so the page knows to reload.
    mark,
    rows: rounds.map((r) => ({
      id: Number(r.id), sessionId: Number(r.session_id), paused: r.session_status === "paused",
      accepting: r.session_status === "live" && r.published_at !== null && Boolean(Number(r.on_stage)),
      auction: String(r.title), auctioneer: String(r.auctioneer), lot: String(r.lot_name ?? "—"),
      highest: money(r.highest_amount), next: money(r.next_amount), leader: String(r.leader ?? ""),
      count: Number(r.bid_count),
    })),
  };
}
export type LiveRounds = Awaited<ReturnType<typeof liveRounds>>;

// Signals for a person to look into, never a finding. Last 7 days of recorded attempts only.
export async function bidIndicators() {
  const recent = "deleted_at IS NULL AND created_at > UTC_TIMESTAMP() - INTERVAL 7 DAY";
  const refused = `outcome = 'rejected' AND ${recent}`;
  const named = async (kind: string, grouped: string) => (await query(
    `SELECT g.*, u.full_name, a.title FROM (${grouped}) g
     JOIN users u ON u.id = g.user_id LEFT JOIN auctions a ON a.id = g.auction_id
     ORDER BY g.last_at DESC LIMIT 20`)).map((r) => ({
    kind, bidderId: Number(r.user_id), bidder: String(r.full_name), auctionId: Number(r.auction_id),
    auction: String(r.title ?? "—"), count: Number(r.n), lastAt: iso(r.last_at) ?? "",
  }));
  const found = await Promise.all([
    named("Repeated rejected bids", `SELECT user_id, auction_id, COUNT(*) AS n, MAX(created_at) AS last_at
      FROM live_bid_requests WHERE ${refused} GROUP BY user_id, auction_id, session_id HAVING COUNT(*) >= 5`),
    named("Repeated bids below the minimum", `SELECT user_id, auction_id, COUNT(*) AS n, MAX(created_at) AS last_at
      FROM live_bid_requests WHERE ${refused} AND reason = 'low' GROUP BY user_id, auction_id, round_id HAVING COUNT(*) >= 3`),
    named("Same refused amount submitted again", `SELECT user_id, auction_id, COUNT(*) AS n, MAX(created_at) AS last_at
      FROM live_bid_requests WHERE ${refused} GROUP BY user_id, auction_id, round_id, amount HAVING COUNT(*) >= 2`),
    named("10 or more attempts within one minute", `SELECT user_id, auction_id, COUNT(*) AS n, MAX(created_at) AS last_at
      FROM live_bid_requests WHERE ${recent} GROUP BY user_id, auction_id, FLOOR(UNIX_TIMESTAMP(created_at) / 60) HAVING COUNT(*) >= 10`),
  ]);
  return found.flat().sort((a, b) => b.lastAt.localeCompare(a.lastAt)).slice(0, 40);
}
export type Indicator = Awaited<ReturnType<typeof bidIndicators>>[number];

export async function bidFilterOptions(auctionId: number, includeLot = "") {
  const chosen = !auctionId && /^[lm][1-9]\d{0,14}$/.test(includeLot) ? includeLot : "";
  const extraLot = chosen
    ? chosen.startsWith("m")
      ? query(`SELECT CONCAT('m', m.id) AS value, CONCAT('Manual lot ', m.lot_number, ' · ', a.title) AS label
         FROM live_manual_lots m JOIN auctions a ON a.id = m.auction_id WHERE m.id = ? AND m.deleted_at IS NULL`,
        [Number(chosen.slice(1))])
      : query(`SELECT CONCAT('l', l.id) AS value, CONCAT(l.name, ' · ', a.title) AS label
         FROM auction_lots l JOIN auctions a ON a.id = l.auction_id WHERE l.id = ? AND l.deleted_at IS NULL`,
        [Number(chosen.slice(1))])
    : Promise.resolve([]);
  const lotSql = auctionId
    ? query(
      `SELECT CONCAT('l', l.id) AS value, CONCAT(l.name, ' · ', a.title) AS label FROM auction_lots l
        JOIN auctions a ON a.id = l.auction_id WHERE l.auction_id = ? AND l.deleted_at IS NULL
       UNION ALL
       SELECT CONCAT('m', m.id), CONCAT('Manual lot ', m.lot_number, ' · ', a.title) FROM live_manual_lots m
        JOIN auctions a ON a.id = m.auction_id WHERE m.auction_id = ? AND m.deleted_at IS NULL ORDER BY value`,
      [auctionId, auctionId])
    : query(
      `(SELECT CONCAT('l', l.id) AS value, CONCAT(l.name, ' · ', a.title) AS label FROM auction_lots l
         JOIN auctions a ON a.id = l.auction_id WHERE l.deleted_at IS NULL ORDER BY l.id DESC LIMIT 250)
       UNION ALL
       (SELECT CONCAT('m', m.id), CONCAT('Manual lot ', m.lot_number, ' · ', a.title) FROM live_manual_lots m
         JOIN auctions a ON a.id = m.auction_id WHERE m.deleted_at IS NULL ORDER BY m.id DESC LIMIT 250)`);
  const [auctions, owners, lots, extra] = await Promise.all([
    query("SELECT id, title FROM auctions ORDER BY title LIMIT 2000"),
    query("SELECT DISTINCT u.id, u.full_name FROM users u JOIN auctions a ON a.created_by = u.id AND u.deleted_at IS NULL ORDER BY u.full_name"),
    lotSql, extraLot,
  ]);
  const byValue = new Map<string, string>();
  for (const r of [...lots, ...extra]) byValue.set(String(r.value), String(r.label));
  return {
    auctions: auctions.map((r) => ({ id: Number(r.id), name: String(r.title) })),
    owners: owners.map((r) => ({ id: Number(r.id), name: String(r.full_name) })),
    lots: Array.from(byValue, ([value, name]) => ({ value, name })),
  };
}
