import "server-only";
import type { RowDataPacket } from "mysql2/promise";
import { getPool } from "./db";

export type PublicAuction = {
  id: number; title: string; description: string; location: string; startsAt: Date; endsAt: Date;
  bannerId: number | null; lots: number; published: boolean; live: boolean;
};

// An auction stays live until midnight East Africa Time (UTC+3) on its start date.
export const endOfDay = (start: Date) => {
  const shift = 3 * 3600_000;
  const day = 86400_000;
  return new Date((Math.floor((start.getTime() + shift) / day) + 1) * day - shift);
};

const select = `SELECT a.id, a.title, a.description, a.location, a.starts_at, a.published_at,
  (SELECT MAX(m.id) FROM media m WHERE m.auction_id = a.id AND m.kind = 'banner' AND m.deleted_at IS NULL) AS banner_id,
  (SELECT COUNT(*) FROM auction_lots l WHERE l.auction_id = a.id AND l.deleted_at IS NULL) AS lots,
  EXISTS (SELECT 1 FROM live_sessions s WHERE s.auction_id = a.id AND s.status = 'live' AND s.deleted_at IS NULL) AS live
  FROM auctions a WHERE a.deleted_at IS NULL`;

const toAuction = (r: RowDataPacket): PublicAuction => ({
  id: Number(r.id), title: r.title, description: r.description, location: r.location,
  startsAt: r.starts_at, endsAt: endOfDay(r.starts_at),
  bannerId: r.banner_id ? Number(r.banner_id) : null, lots: Number(r.lots), published: r.published_at !== null, live: Number(r.live) === 1,
});

export async function listPublic() {
  const [rows] = await getPool().execute<RowDataPacket[]>(
    `${select} AND a.published_at IS NOT NULL
     AND (DATE(a.starts_at + INTERVAL 3 HOUR) >= DATE(UTC_TIMESTAMP() + INTERVAL 3 HOUR)
       OR EXISTS (SELECT 1 FROM live_sessions s WHERE s.auction_id = a.id AND s.status = 'live' AND s.deleted_at IS NULL))
     ORDER BY live DESC, a.starts_at`);
  return rows.map(toAuction);
}

// The owner can preview a draft; everyone else only sees published auctions.
export async function getPublic(id: number, viewerId = 0) {
  const [rows] = await getPool().execute<RowDataPacket[]>(
    `${select} AND a.id = ? AND (a.published_at IS NOT NULL OR a.created_by = ?)`, [id, viewerId]);
  return rows[0] ? toAuction(rows[0]) : null;
}

export async function isSubscribed(userId: number, auctionId: number) {
  const [rows] = await getPool().execute<RowDataPacket[]>(
    "SELECT id FROM notifications WHERE user_id = ? AND auction_id = ? AND deleted_at IS NULL", [userId, auctionId]);
  return rows.length > 0;
}

export async function subscribe(userId: number, auctionId: number, lang: string) {
  await getPool().execute(
    `INSERT INTO notifications (user_id, auction_id, lang, created_by) VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE deleted_at = NULL, deleted_by = NULL`, [userId, auctionId, lang, userId]);
}

// Also cancels every reminder and update that is still waiting to be sent.
export async function unsubscribe(userId: number, auctionId: number) {
  await getPool().execute(
    "UPDATE notifications SET deleted_at = UTC_TIMESTAMP(), deleted_by = ? WHERE user_id = ? AND auction_id = ? AND deleted_at IS NULL",
    [userId, userId, auctionId]);
  await getPool().execute(
    "UPDATE email_queue SET status = 'cancelled' WHERE user_id = ? AND auction_id = ? AND status = 'pending' AND type NOT IN ('winner','invite')",
    [userId, auctionId]);
}

// For the link at the bottom of an email.
export async function unsubscribeById(id: number) {
  const [rows] = await getPool().execute<RowDataPacket[]>("SELECT user_id, auction_id FROM notifications WHERE id = ?", [id]);
  if (rows[0]) await unsubscribe(Number(rows[0].user_id), Number(rows[0].auction_id));
}
