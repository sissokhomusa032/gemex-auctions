import "server-only";
import type { RowDataPacket } from "mysql2/promise";
import { getPool } from "./db";
import { getUser } from "./session";

// Admins are the accounts with role 'admin' in the users table.
export async function isAdmin(userId: number) {
  const [rows] = await getPool().execute<RowDataPacket[]>("SELECT role FROM users WHERE id = ? AND deleted_at IS NULL", [userId]);
  return rows[0]?.role === "admin";
}

export async function getAdmin() {
  const user = await getUser();
  return user && (await isAdmin(user.id)) ? user : null;
}
