import "server-only";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { decryptNida, encryptNida, hashPassword, nidaHash, phoneTaken } from "./accounts";
import { getPool } from "./db";
import { localPhone } from "./validation";

// Callers must check that the signed-in user is an admin.
export type AuctioneerStatus = "active" | "unverified" | "deactivated";
export type AuctioneerRow = {
  id: number; name: string; email: string; phone: string; nida: string; status: AuctioneerStatus;
  created: Date; verified: Date | null; deactivated: Date | null; auctions: number;
};
export type AuctioneerInput = { name: string; email: string; phone: string; nida: string };
export type SaveOutcome = "ok" | "exists" | "missing";

const duplicate = (error: unknown) => (error as { code?: string }).code === "ER_DUP_ENTRY";

export async function listAuctioneers(): Promise<AuctioneerRow[]> {
  const [rows] = await getPool().execute<RowDataPacket[]>(
    `SELECT u.id, u.full_name, u.email, u.phone, u.nida_encrypted, u.created_at, u.email_verified_at, u.deleted_at,
       (SELECT COUNT(*) FROM auctions a WHERE a.created_by = u.id AND a.deleted_at IS NULL) AS auctions
     FROM users u WHERE u.role = 'auctioneer' ORDER BY u.id DESC`);
  return rows.map((r) => ({
    id: Number(r.id), name: String(r.full_name), email: String(r.email), phone: localPhone(String(r.phone ?? "")),
    nida: decryptNida(r.nida_encrypted), status: r.deleted_at ? "deactivated" : r.email_verified_at ? "active" : "unverified",
    created: r.created_at, verified: r.email_verified_at, deactivated: r.deleted_at, auctions: Number(r.auctions),
  }));
}

// The email stays unverified, so the first sign-in sends the usual code.
export async function createAuctioneer(a: AuctioneerInput, password: string, adminId: number): Promise<SaveOutcome> {
  if (await phoneTaken(a.phone)) return "exists";
  try {
    await getPool().execute(
      `INSERT INTO users (full_name, email, phone, nida_encrypted, nida_hash, password_hash, role, created_by)
       VALUES (?, ?, ?, ?, ?, ?, 'auctioneer', ?)`,
      [a.name, a.email, a.phone, encryptNida(a.nida), nidaHash(a.nida), await hashPassword(password), adminId]);
    return "ok";
  } catch (error) {
    if (duplicate(error)) return "exists";
    throw error;
  }
}

export async function updateAuctioneer(id: number, a: AuctioneerInput, adminId: number): Promise<SaveOutcome> {
  if (await phoneTaken(a.phone, id)) return "exists";
  const hash = nidaHash(a.nida);
  try {
    // MySQL assigns left to right, so the two checks still see the old email and NIDA.
    const [result] = await getPool().execute<ResultSetHeader>(
      `UPDATE users SET email_verified_at = IF(email = ?, email_verified_at, NULL), nida_verified_at = IF(nida_hash = ?, nida_verified_at, NULL),
         full_name = ?, email = ?, phone = ?, nida_encrypted = ?, nida_hash = ?, updated_by = ?
       WHERE id = ? AND role = 'auctioneer' AND deleted_at IS NULL`,
      [a.email, hash, a.name, a.email, a.phone, encryptNida(a.nida), hash, adminId, id]);
    return result.affectedRows ? "ok" : "missing";
  } catch (error) {
    if (duplicate(error)) return "exists";
    throw error;
  }
}

// Soft delete. An auctioneer with an open live room is skipped. Returns how many changed.
export async function deactivateAuctioneers(ids: number[], adminId: number) {
  const pool = getPool();
  const [result] = await pool.query<ResultSetHeader>(
    `UPDATE users SET deleted_at = UTC_TIMESTAMP(), deleted_by = ?, updated_by = ?
     WHERE id IN (?) AND role = 'auctioneer' AND deleted_at IS NULL
     AND NOT EXISTS (SELECT 1 FROM auctions a JOIN live_sessions s ON s.auction_id = a.id
       WHERE a.created_by = users.id AND s.status IN ('ready','live','paused') AND s.deleted_at IS NULL)`,
    [adminId, adminId, ids]);
  await pool.query(
    `UPDATE sessions s JOIN users u ON u.id = s.user_id SET s.deleted_at = UTC_TIMESTAMP(), s.deleted_by = ?
     WHERE u.id IN (?) AND u.role = 'auctioneer' AND u.deleted_at IS NOT NULL AND s.deleted_at IS NULL`,
    [adminId, ids]);
  return result.affectedRows;
}

export async function restoreAuctioneers(ids: number[], adminId: number) {
  const [result] = await getPool().query<ResultSetHeader>(
    "UPDATE users SET deleted_at = NULL, deleted_by = NULL, updated_by = ? WHERE id IN (?) AND role = 'auctioneer' AND deleted_at IS NOT NULL",
    [adminId, ids]);
  return result.affectedRows;
}
