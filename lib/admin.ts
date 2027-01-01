import "server-only";
import type { RowDataPacket } from "mysql2/promise";
import { redirect } from "next/navigation";
import { connection } from "next/server";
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

// For admin pages: anyone else is sent to log in, then back to the same page.
export async function requireAdmin(lang: string, path = "") {
  await connection();
  const admin = await getAdmin();
  if (!admin) redirect(`/${lang}/login?next=/${lang}/admin${path}`);
  return admin;
}

export const queryRows = async (sql: string, values: (string | number)[] = []) =>
  (await getPool().execute<RowDataPacket[]>(sql, values))[0];
