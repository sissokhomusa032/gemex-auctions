import "server-only";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { getPool } from "./db";
import type { LiveStatus } from "./live";
import { announce } from "./announce";

export type ManualInput = { number: string; startingPrice: number; bidIncrement: number };
export type ManualError = "invalid" | "used" | "busy" | "failed" | null;

const MAX_PRICE = 1_000_000_000_000;
const isPrice = (value: number) => Number.isInteger(value) && value > 0 && value <= MAX_PRICE;
const toId = (value: unknown) => (value ? Number(value) : null);

// The latest session of an auction. Drafts are visible to their owner only.
export async function getStage(auctionId: number, userId: number) {
  const [rows] = await getPool().execute<RowDataPacket[]>(
    `SELECT s.id, s.status, s.presented_lot_id, s.presented_manual_id FROM live_sessions s JOIN auctions a ON a.id = s.auction_id
     WHERE a.id = ? AND (a.published_at IS NOT NULL OR a.created_by = ?) AND a.deleted_at IS NULL AND s.deleted_at IS NULL
     ORDER BY s.id DESC LIMIT 1`, [auctionId, userId]);
  return rows[0]
    ? { sessionId: Number(rows[0].id), status: rows[0].status as LiveStatus, lotId: toId(rows[0].presented_lot_id), manualId: toId(rows[0].presented_manual_id) }
    : null;
}

export async function presenterStage(sessionId: number, userId: number) {
  const [rows] = await getPool().execute<RowDataPacket[]>(
    `SELECT s.auction_id FROM live_sessions s JOIN auctions a ON a.id = s.auction_id
     WHERE s.id = ? AND a.created_by = ? AND s.deleted_at IS NULL AND a.deleted_at IS NULL`, [sessionId, userId]);
  return rows[0] ? { auctionId: Number(rows[0].auction_id) } : null;
}

export async function getManualLot(sessionId: number, id: number) {
  const [rows] = await getPool().execute<RowDataPacket[]>(
    "SELECT id, lot_number, starting_price, bid_increment FROM live_manual_lots WHERE id = ? AND session_id = ? AND deleted_at IS NULL",
    [id, sessionId]);
  return rows[0]
    ? { id: Number(rows[0].id), number: String(rows[0].lot_number), startingPrice: Number(rows[0].starting_price), bidIncrement: Number(rows[0].bid_increment) }
    : null;
}

// Only the owner can present, only a lot of this auction, and only while the session is not over.
export async function presentLot(sessionId: number, lotId: number, userId: number) {
  const pool = getPool();
  const db = await pool.getConnection();
  let result: ResultSetHeader;
  try {
    // Lock the session like bidding does, so a round cannot open while the lot is being changed.
    await db.query("SET TRANSACTION ISOLATION LEVEL READ COMMITTED");
    await db.beginTransaction();
    await db.execute("SELECT id FROM live_sessions WHERE id = ? FOR UPDATE", [sessionId]);
    [result] = await db.execute<ResultSetHeader>(
    `UPDATE live_sessions s JOIN auctions a ON a.id = s.auction_id
     JOIN auction_lots l ON l.auction_id = a.id AND l.id = ? AND l.deleted_at IS NULL
     SET s.presented_lot_id = l.id, s.presented_manual_id = NULL, s.state_version = s.state_version + 1, s.updated_by = ?
     WHERE s.id = ? AND a.created_by = ? AND s.deleted_at IS NULL AND a.deleted_at IS NULL
     AND s.status NOT IN ('completed','cancelled')
     AND NOT EXISTS (SELECT 1 FROM live_lot_rounds r WHERE r.session_id = s.id AND r.status = 'open' AND r.deleted_at IS NULL)`, [lotId, userId, sessionId, userId]);
    await db.commit();
  } catch (error) {
    await db.rollback();
    throw error;
  } finally {
    db.release();
  }
  if (!result.affectedRows) return false;
  await pool.execute(
    "INSERT INTO live_events (session_id, lot_id, user_id, action, created_by) VALUES (?, ?, ?, 'lot_presented', ?)",
    [sessionId, lotId, userId, userId]);
  await announce(sessionId);
  return true;
}

// Presents an item typed in by the auctioneer. No auction lot is created.
export async function presentManual(sessionId: number, input: ManualInput, userId: number): Promise<ManualError> {
  const number = String(input?.number ?? "").trim();
  const startingPrice = Number(input?.startingPrice);
  const bidIncrement = Number(input?.bidIncrement);
  if (!/^[\p{L}\p{N} ._/-]{1,20}$/u.test(number) || !isPrice(startingPrice) || !isPrice(bidIncrement)) return "invalid";

  const db = await getPool().getConnection();
  const stop = async (error: ManualError) => {
    await db.rollback();
    return error;
  };
  try {
    await db.query("SET TRANSACTION ISOLATION LEVEL READ COMMITTED");
    await db.beginTransaction();
    // The same lock that bidding uses, so a round cannot open halfway through.
    const [sessions] = await db.execute<RowDataPacket[]>(
      `SELECT s.auction_id FROM live_sessions s JOIN auctions a ON a.id = s.auction_id
       WHERE s.id = ? AND a.created_by = ? AND s.status NOT IN ('completed','cancelled') AND s.deleted_at IS NULL AND a.deleted_at IS NULL
       FOR UPDATE`, [sessionId, userId]);
    if (!sessions[0]) return await stop("failed");
    const [open] = await db.execute<RowDataPacket[]>(
      "SELECT id FROM live_lot_rounds WHERE session_id = ? AND status = 'open' AND deleted_at IS NULL", [sessionId]);
    if (open.length) return await stop("busy");

    const [found] = await db.execute<RowDataPacket[]>(
      "SELECT id, starting_price, bid_increment FROM live_manual_lots WHERE session_id = ? AND lot_number = ?", [sessionId, number]);
    let id: number;
    if (found[0]) {
      id = Number(found[0].id);
      if (Number(found[0].starting_price) !== startingPrice || Number(found[0].bid_increment) !== bidIncrement) {
        // Prices cannot change once bidding has been opened on this number.
        const [rounds] = await db.execute<RowDataPacket[]>("SELECT id FROM live_lot_rounds WHERE manual_lot_id = ?", [id]);
        if (rounds.length) return await stop("used");
        await db.execute("UPDATE live_manual_lots SET starting_price = ?, bid_increment = ?, updated_by = ? WHERE id = ?",
          [startingPrice, bidIncrement, userId, id]);
      }
    } else {
      const [made] = await db.execute<ResultSetHeader>(
        `INSERT INTO live_manual_lots (session_id, auction_id, lot_number, starting_price, bid_increment, created_by)
         VALUES (?, ?, ?, ?, ?, ?)`, [sessionId, sessions[0].auction_id, number, startingPrice, bidIncrement, userId]);
      id = made.insertId;
    }
    await db.execute("UPDATE live_sessions SET presented_manual_id = ?, presented_lot_id = NULL, state_version = state_version + 1, updated_by = ? WHERE id = ?",
      [id, userId, sessionId]);
    await db.execute("INSERT INTO live_events (session_id, user_id, action, details, created_by) VALUES (?, ?, 'manual_presented', ?, ?)",
      [sessionId, userId, number, userId]);
    await db.commit();
    await announce(sessionId);
    return null;
  } catch (error) {
    await db.rollback();
    console.error("Presenting failed:", (error as { code?: string }).code);
    return "failed";
  } finally {
    db.release();
  }
}
