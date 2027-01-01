import "server-only";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { decryptNida, encryptNida, hashPassword, nidaHash, phoneTaken } from "./accounts";
import { getPool } from "./db";
import { localPhone } from "./validation";

export const DEFAULT_PASSWORD = "Default@2026";
export const roles = ["admin", "auctioneer", "user"] as const;
export type Role = (typeof roles)[number];
export type UserStatus = "active" | "unverified" | "deactivated";
export type UserRow = {
  id: number; name: string; email: string; phone: string; nida: string; role: Role; status: UserStatus;
  created: Date; verified: Date | null; deactivated: Date | null; auctions: number;
};
export type UserInput = { name: string; email: string; phone: string; nida: string; role: Role };
export type SaveOutcome = "ok" | "exists" | "missing";

const duplicate = (error: unknown) => (error as { code?: string }).code === "ER_DUP_ENTRY";
const noOpenRoom = `NOT EXISTS (SELECT 1 FROM auctions a JOIN live_sessions s ON s.auction_id = a.id
  WHERE a.created_by = users.id AND s.status IN ('ready','live','paused') AND s.deleted_at IS NULL)`;

export async function listUsers(): Promise<UserRow[]> {
  const [rows] = await getPool().execute<RowDataPacket[]>(
    `SELECT u.id, u.full_name, u.email, u.phone, u.role, u.nida_encrypted, u.created_at, u.email_verified_at, u.deleted_at,
       (SELECT COUNT(*) FROM auctions a WHERE a.created_by = u.id AND a.deleted_at IS NULL) AS auctions
     FROM users u WHERE u.role <> 'removed' ORDER BY u.id DESC`);
  return rows.map((r) => ({
    id: Number(r.id), name: String(r.full_name), email: String(r.email), phone: localPhone(String(r.phone ?? "")),
    nida: decryptNida(r.nida_encrypted), role: r.role as Role,
    status: r.deleted_at ? "deactivated" : r.email_verified_at ? "active" : "unverified",
    created: r.created_at, verified: r.email_verified_at, deactivated: r.deleted_at, auctions: Number(r.auctions),
  }));
}

export async function createUser(a: UserInput, password: string, adminId: number): Promise<SaveOutcome> {
  if (await phoneTaken(a.phone)) return "exists";
  try {
    await getPool().execute(
      `INSERT INTO users (full_name, email, phone, nida_encrypted, nida_hash, password_hash, role, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [a.name, a.email, a.phone, encryptNida(a.nida), nidaHash(a.nida), await hashPassword(password), a.role, adminId]);
    return "ok";
  } catch (error) {
    if (duplicate(error)) return "exists";
    throw error;
  }
}

export async function updateUser(id: number, a: UserInput, adminId: number): Promise<SaveOutcome> {
  if (a.phone && (await phoneTaken(a.phone, id))) return "exists";
  const hash = a.nida ? nidaHash(a.nida) : null;
  try {
    const [result] = await getPool().execute<ResultSetHeader>(
      `UPDATE users SET email_verified_at = IF(email = ?, email_verified_at, NULL),
         nida_verified_at = IF(? IS NULL OR nida_hash = ?, nida_verified_at, NULL),
         full_name = ?, email = ?, phone = COALESCE(?, phone), nida_encrypted = COALESCE(?, nida_encrypted),
         nida_hash = COALESCE(?, nida_hash), updated_by = ?, role = IF(role = ? OR ${noOpenRoom}, ?, role)
       WHERE id = ? AND role <> 'removed' AND deleted_at IS NULL`,
      [a.email, hash, hash, a.name, a.email, a.phone || null, a.nida ? encryptNida(a.nida) : null, hash, adminId, a.role, a.role, id]);
    return result.affectedRows ? "ok" : "missing";
  } catch (error) {
    if (duplicate(error)) return "exists";
    throw error;
  }
}

async function endSessions(ids: number[], adminId: number, onlyClosed: boolean) {
  await getPool().query(
    `UPDATE sessions s JOIN users u ON u.id = s.user_id SET s.deleted_at = UTC_TIMESTAMP(), s.deleted_by = ?
     WHERE u.id IN (?) ${onlyClosed ? "AND u.deleted_at IS NOT NULL" : ""} AND s.deleted_at IS NULL`,
    [adminId, ids]);
}

async function change(set: string, where: string, ids: number[], adminId: number) {
  const [result] = await getPool().query<ResultSetHeader>(
    `UPDATE users SET ${set}, updated_by = ? WHERE id IN (?) AND role <> 'removed' ${where}`, [adminId, ids]);
  return result.affectedRows;
}

export async function deactivateUsers(ids: number[], adminId: number) {
  const done = await change(`deleted_at = UTC_TIMESTAMP(), deleted_by = ${Number(adminId)}`, `AND deleted_at IS NULL AND ${noOpenRoom}`, ids, adminId);
  await endSessions(ids, adminId, true);
  return done;
}

export async function deleteUsers(ids: number[], adminId: number) {
  const done = await change(`role = 'removed', deleted_at = COALESCE(deleted_at, UTC_TIMESTAMP()), deleted_by = ${Number(adminId)}`, `AND ${noOpenRoom}`, ids, adminId);
  await endSessions(ids, adminId, true);
  return done;
}

export const activateUsers = (ids: number[], adminId: number) =>
  change("deleted_at = NULL, deleted_by = NULL", "AND deleted_at IS NOT NULL", ids, adminId);

export const verifyUsers = (ids: number[], adminId: number) =>
  change("email_verified_at = UTC_TIMESTAMP()", "AND deleted_at IS NULL AND email_verified_at IS NULL", ids, adminId);

export async function resetPasswords(ids: number[], adminId: number) {
  let done = 0;
  for (const id of ids) {
    done += await change(`password_hash = '${await hashPassword(DEFAULT_PASSWORD)}'`, "AND deleted_at IS NULL", [id], adminId);
  }
  await endSessions(ids, adminId, false);
  return done;
}
