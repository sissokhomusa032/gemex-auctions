import "server-only";
import type { PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { getPool } from "./db";

export type BidAction = "open" | "close" | "confirm" | "unsold" | "bid";
export type BidError = "denied" | "moved" | "failed" | null;
export type ItemRef = { source: "lot" | "manual"; id: number };
export type Bidding = {
  state: "none" | "open" | "closed" | "sold" | "unsold";
  bids: { name: string; amount: number; at: string; mine: boolean }[];
  count: number; next: number; canBid: boolean;
};

const add = (a: number, b: number) => (Math.round(a * 100) + Math.round(b * 100)) / 100;
// The column name comes from a fixed pair, never from the request.
const column = (item: ItemRef) => (item.source === "manual" ? "manual_lot_id" : "lot_id");

const latestRound = async (db: PoolConnection, item: ItemRef) => {
  const [rows] = await db.execute<RowDataPacket[]>(
    `SELECT id, status, outcome FROM live_lot_rounds WHERE ${column(item)} = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT 1`, [item.id]);
  return rows[0];
};

const topBids = async (db: PoolConnection, roundId: number) => {
  const [rows] = await db.execute<RowDataPacket[]>(
    `SELECT b.id, b.user_id, b.amount, b.created_at, u.full_name FROM live_bids b JOIN users u ON u.id = b.user_id
     WHERE b.round_id = ? AND b.deleted_at IS NULL ORDER BY b.amount DESC LIMIT 10`, [roundId]);
  return rows;
};

const isModerator = async (db: PoolConnection, auctionId: number, userId: number) => {
  const [rows] = await db.execute<RowDataPacket[]>(
    "SELECT id FROM live_moderators WHERE auction_id = ? AND user_id = ? AND deleted_at IS NULL", [auctionId, userId]);
  return rows.length > 0;
};

export async function getBidding(auctionId: number, item: ItemRef & { startingPrice: number; bidIncrement: number }, userId: number): Promise<Bidding> {
  const db = await getPool().getConnection();
  try {
    const round = await latestRound(db, item);
    const rows = round ? await topBids(db, round.id) : [];
    const [total] = await db.execute<RowDataPacket[]>("SELECT COUNT(*) AS n FROM live_bids WHERE round_id = ? AND deleted_at IS NULL", [round?.id ?? 0]);
    const [owner] = await db.execute<RowDataPacket[]>("SELECT created_by FROM auctions WHERE id = ?", [auctionId]);
    const state = !round ? "none" : round.status === "open" ? "open" : (round.outcome ?? "closed") as Bidding["state"];
    return {
      state,
      bids: rows.map((r) => ({ name: String(r.full_name), amount: Number(r.amount), at: (r.created_at as Date).toISOString(), mine: Number(r.user_id) === userId })),
      count: Number(total[0].n),
      next: rows[0] ? add(Number(rows[0].amount), item.bidIncrement) : item.startingPrice,
      canBid: state === "open" && Number(owner[0]?.created_by) !== userId && Number(rows[0]?.user_id) !== userId && !(await isModerator(db, auctionId, userId)),
    };
  } finally {
    db.release();
  }
}

// Every change locks the session row first, so bids and auctioneer actions happen one at a time.
export async function actOnLot(sessionId: number, item: ItemRef, userId: number, action: BidAction, amount = 0): Promise<BidError> {
  const db = await getPool().getConnection();
  try {
    await db.beginTransaction();
    const error = await apply(db, sessionId, item, userId, action, amount);
    if (error) await db.rollback();
    else await db.commit();
    // Written after the rollback, so a refused bid stays in the history. A logging failure never changes the result.
    if (error && action === "bid") await db.execute(
      `INSERT INTO live_events (session_id, lot_id, user_id, action, details, created_by)
       SELECT id, ?, ?, 'bid_rejected', ?, ? FROM live_sessions WHERE id = ?`,
      [item.source === "lot" ? item.id : null, userId, JSON.stringify({ source: item.source, item: item.id, amount, reason: error }), userId, sessionId],
    ).catch(() => {});
    return error;
  } catch (error) {
    await db.rollback();
    console.error("Bidding failed:", (error as { code?: string }).code);
    return "failed";
  } finally {
    db.release();
  }
}

async function apply(db: PoolConnection, sessionId: number, item: ItemRef, userId: number, action: BidAction, amount: number): Promise<BidError> {
  // The item must still be the one on screen.
  const join = item.source === "manual"
    ? "JOIN live_manual_lots l ON l.id = s.presented_manual_id AND l.session_id = s.id AND l.deleted_at IS NULL"
    : "JOIN auction_lots l ON l.id = s.presented_lot_id AND l.auction_id = s.auction_id AND l.deleted_at IS NULL";
  const [rows] = await db.execute<RowDataPacket[]>(
    `SELECT s.status, s.auction_id, a.created_by, a.published_at, l.starting_price, l.bid_increment
     FROM live_sessions s JOIN auctions a ON a.id = s.auction_id ${join}
     WHERE s.id = ? AND l.id = ? AND s.deleted_at IS NULL AND a.deleted_at IS NULL FOR UPDATE`, [sessionId, item.id]);
  const s = rows[0];
  if (!s) return "moved";
  const owner = Number(s.created_by) === userId;
  const lotId = item.source === "lot" ? item.id : null;
  const round = await latestRound(db, item);
  const top = round ? (await topBids(db, round.id))[0] : undefined;

  if (action === "bid") {
    if (owner || !s.published_at || s.status !== "live" || round?.status !== "open") return "denied";
    if (Number(top?.user_id) === userId || (await isModerator(db, s.auction_id, userId))) return "denied";
    // Someone removed from the session cannot keep bidding.
    const [banned] = await db.execute<RowDataPacket[]>(
      "SELECT id FROM live_participants WHERE session_id = ? AND user_id = ? AND blocked_at IS NOT NULL AND deleted_at IS NULL", [sessionId, userId]);
    if (banned.length) return "denied";
    const next = top ? add(Number(top.amount), Number(s.bid_increment)) : Number(s.starting_price);
    if (amount !== next) return "moved";
    await db.execute(`INSERT INTO live_bids (round_id, auction_id, ${column(item)}, user_id, amount, created_by) VALUES (?, ?, ?, ?, ?, ?)`,
      [round.id, s.auction_id, item.id, userId, next, userId]);
    await db.execute("INSERT INTO live_events (session_id, lot_id, user_id, action, details, created_by) VALUES (?, ?, ?, 'bid_accepted', ?, ?)",
      [sessionId, lotId, userId, JSON.stringify({ source: item.source, item: item.id, round: Number(round.id), amount: next }), userId]);
    return null;
  }

  if (!owner) return "denied";
  let roundId = Number(round?.id);
  if (action === "open") {
    // A sold lot never reopens.
    if (s.status !== "live" || (round && round.outcome !== "unsold")) return "denied";
    const [made] = await db.execute<ResultSetHeader>(
      `INSERT INTO live_lot_rounds (session_id, auction_id, ${column(item)}, status, opened_at, created_by) VALUES (?, ?, ?, 'open', UTC_TIMESTAMP(), ?)`,
      [sessionId, s.auction_id, item.id, userId]);
    roundId = made.insertId;
  } else if (action === "close") {
    if (round?.status !== "open") return "denied";
    await db.execute("UPDATE live_lot_rounds SET status = 'closed', closed_at = UTC_TIMESTAMP(), updated_by = ? WHERE id = ?", [userId, round.id]);
  } else {
    if (!round || round.outcome) return "denied";
    if (action === "confirm") {
      if (round.status !== "closed" || !top) return "denied";
      await db.execute(
        `INSERT INTO live_lot_results (round_id, auction_id, ${column(item)}, bid_id, winner_user_id, amount, confirmed_at, created_by)
         VALUES (?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(), ?)`, [round.id, s.auction_id, item.id, top.id, top.user_id, top.amount, userId]);
    } else if (top) return "denied";
    await db.execute(
      "UPDATE live_lot_rounds SET status = 'closed', closed_at = COALESCE(closed_at, UTC_TIMESTAMP()), outcome = ?, updated_by = ? WHERE id = ?",
      [action === "confirm" ? "sold" : "unsold", userId, round.id]);
  }
  await db.execute("INSERT INTO live_events (session_id, lot_id, user_id, action, details, created_by) VALUES (?, ?, ?, ?, ?, ?)",
    [sessionId, lotId, userId, `bidding_${action}`, JSON.stringify({ source: item.source, item: item.id, round: roundId }), userId]);
  return null;
}
