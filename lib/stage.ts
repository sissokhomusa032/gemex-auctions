import "server-only";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { getPool } from "./db";
import type { LiveStatus } from "./live";

// The latest session of an auction. Drafts are visible to their owner only.
export async function getStage(auctionId: number, userId: number) {
  const [rows] = await getPool().execute<RowDataPacket[]>(
    `SELECT s.id, s.status, s.presented_lot_id FROM live_sessions s JOIN auctions a ON a.id = s.auction_id
     WHERE a.id = ? AND (a.published_at IS NOT NULL OR a.created_by = ?) AND a.deleted_at IS NULL AND s.deleted_at IS NULL
     ORDER BY s.id DESC LIMIT 1`, [auctionId, userId]);
  return rows[0]
    ? { sessionId: Number(rows[0].id), status: rows[0].status as LiveStatus, lotId: rows[0].presented_lot_id ? Number(rows[0].presented_lot_id) : null }
    : null;
}

export async function presenterStage(sessionId: number, userId: number) {
  const [rows] = await getPool().execute<RowDataPacket[]>(
    `SELECT s.auction_id, s.presented_lot_id FROM live_sessions s JOIN auctions a ON a.id = s.auction_id
     WHERE s.id = ? AND a.created_by = ? AND s.deleted_at IS NULL AND a.deleted_at IS NULL`, [sessionId, userId]);
  return rows[0]
    ? { auctionId: Number(rows[0].auction_id), lotId: rows[0].presented_lot_id ? Number(rows[0].presented_lot_id) : null }
    : null;
}

// Only the owner can present, only a lot of this auction, and only while the session is not over.
export async function presentLot(sessionId: number, lotId: number, userId: number) {
  const pool = getPool();
  const [result] = await pool.execute<ResultSetHeader>(
    `UPDATE live_sessions s JOIN auctions a ON a.id = s.auction_id
     JOIN auction_lots l ON l.auction_id = a.id AND l.id = ? AND l.deleted_at IS NULL
     SET s.presented_lot_id = l.id, s.updated_by = ?
     WHERE s.id = ? AND a.created_by = ? AND s.deleted_at IS NULL AND a.deleted_at IS NULL
     AND s.status NOT IN ('completed','cancelled')
     AND NOT EXISTS (SELECT 1 FROM live_lot_rounds r WHERE r.session_id = s.id AND r.status = 'open' AND r.deleted_at IS NULL)`, [lotId, userId, sessionId, userId]);
  if (!result.affectedRows) return false;
  await pool.execute(
    "INSERT INTO live_events (session_id, lot_id, user_id, action, created_by) VALUES (?, ?, ?, 'lot_presented', ?)",
    [sessionId, lotId, userId, userId]);
  return true;
}
