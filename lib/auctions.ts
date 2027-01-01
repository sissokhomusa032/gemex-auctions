import "server-only";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { getPool } from "./db";
import { getUser } from "./session";
import { isAdmin } from "./admin";

export type Auction = {
  id: number; title: string; description: string; location: string; startsAt: Date; published: boolean; bannerId: number | null; closed?: boolean;
};
export type AuctionInput = { title: string; description: string; location: string; startsAt: Date };

export async function isAuctioneer(userId: number) {
  const [rows] = await getPool().execute<RowDataPacket[]>("SELECT role FROM users WHERE id = ?", [userId]);
  return rows[0]?.role === "auctioneer";
}

// Returns the signed-in auctioneer, or null. Call it on every protected page and action.
export async function getAuctioneer() {
  const user = await getUser();
  if (!user) return null;
  // Admins can do everything auctioneers can.
  if (await isAdmin(user.id)) return user;
  return (await isAuctioneer(user.id)) ? user : null;
}

const select = `SELECT a.*,
  (SELECT MAX(m.id) FROM media m WHERE m.auction_id = a.id AND m.kind = 'banner' AND m.deleted_at IS NULL) AS banner_id,
  (SELECT COUNT(*) FROM auction_lots l WHERE l.auction_id = a.id AND l.deleted_at IS NULL) AS lots,
  EXISTS (SELECT 1 FROM live_sessions s WHERE s.auction_id = a.id AND s.status = 'completed' AND s.deleted_at IS NULL) AS closed
  FROM auctions a WHERE a.deleted_at IS NULL AND a.created_by = ?`;

const toAuction = (row: RowDataPacket): Auction & { lots: number } => ({
  id: Number(row.id), title: row.title, description: row.description, location: row.location,
  startsAt: row.starts_at, published: row.published_at !== null,
  bannerId: row.banner_id ? Number(row.banner_id) : null, lots: Number(row.lots), closed: Boolean(row.closed),
});

export async function ownerFor(auctionId: number, userId: number) {
  if (!(await isAdmin(userId))) return userId;
  const [rows] = await getPool().execute<RowDataPacket[]>("SELECT created_by FROM auctions WHERE id = ?", [auctionId]);
  return Number(rows[0]?.created_by ?? userId);
}
export async function adminLocked(auctionId: number, userId: number) {
  if (!(await isAdmin(userId))) return false;
  const [rows] = await getPool().execute<RowDataPacket[]>(
    "SELECT id FROM live_sessions WHERE auction_id = ? AND status IN ('live','paused','completed') AND deleted_at IS NULL LIMIT 1", [auctionId]);
  return rows.length > 0;
}
export async function listAuctions(userId: number) {
  const [rows] = await getPool().execute<RowDataPacket[]>(`${select} ORDER BY a.starts_at DESC`, [userId]);
  return rows.map(toAuction);
}

export async function getAuction(id: number, userId: number) {
  const [rows] = await getPool().execute<RowDataPacket[]>(`${select} AND a.id = ?`, [await ownerFor(id, userId), id]);
  return rows[0] ? toAuction(rows[0]) : null;
}

// Publishes only auctions with a banner and a photo on every lot. Returns how many could not be published.
export async function publishAuctions(ids: number[], userId: number) {
  const pool = getPool();
  let left = 0;
  for (const id of ids) {
  const owner = await ownerFor(id, userId);
  await pool.query(
    `UPDATE auctions a SET a.published_at = UTC_TIMESTAMP(), a.updated_by = ?
     WHERE a.id IN (?) AND a.created_by = ? AND a.published_at IS NULL AND a.deleted_at IS NULL
     AND EXISTS (SELECT 1 FROM media m WHERE m.auction_id = a.id AND m.kind = 'banner' AND m.deleted_at IS NULL)
     AND NOT EXISTS (SELECT 1 FROM auction_lots l WHERE l.auction_id = a.id AND l.deleted_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM media i WHERE i.lot_id = l.id AND i.mime LIKE 'image/%' AND i.deleted_at IS NULL))`,
    [userId, [id], owner]);
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT COUNT(*) AS total FROM auctions WHERE id IN (?) AND created_by = ? AND published_at IS NULL AND deleted_at IS NULL",
    [[id], owner]);
  left += Number(rows[0].total);
  }
  return left;
}

export async function unpublishAuction(id: number, userId: number) {
  await getPool().execute(
    "UPDATE auctions SET published_at = NULL, updated_by = ? WHERE id = ? AND created_by = ? AND deleted_at IS NULL",
    [userId, id, await ownerFor(id, userId)]);
}

// Soft delete: the rows stay in the database.
export async function removeAuctions(ids: number[], userId: number) {
  for (const id of ids) {
    if (await adminLocked(id, userId)) continue;
    await getPool().execute(
      "UPDATE auctions SET deleted_at = UTC_TIMESTAMP(), deleted_by = ? WHERE id = ? AND created_by = ? AND deleted_at IS NULL",
      [userId, id, await ownerFor(id, userId)]);
  }
}

// Creates a draft, or updates an owned auction. Returns the auction id.
export async function storeAuction(a: AuctionInput, userId: number, id?: number): Promise<number> {
  const values = [a.title, a.description, a.location, a.startsAt];
  if (id) {
    await getPool().execute(
      `UPDATE auctions SET title = ?, description = ?, location = ?, starts_at = ?, updated_by = ?
       WHERE id = ? AND created_by = ? AND deleted_at IS NULL`, [...values, userId, id, await ownerFor(id, userId)]);
    return id;
  }
  const [result] = await getPool().execute<ResultSetHeader>(
    "INSERT INTO auctions (title, description, location, starts_at, created_by) VALUES (?, ?, ?, ?, ?)", [...values, userId]);
  return result.insertId;
}
