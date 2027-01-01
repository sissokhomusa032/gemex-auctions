import "server-only";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cookies } from "next/headers";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { getPool } from "./db";
import { phoneVariants } from "./validation";

export const COOKIE = "session";
const DAYS = 7;
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
export const cookieOptions = {
  httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge: DAYS * 86400,
};

export async function passwordMatches(password: string, stored: string) {
  const [, salt = "00", hash = ""] = stored.split(":");
  const actual = (await promisify(scrypt)(password, Buffer.from(salt, "hex"), 64)) as Buffer;
  const expected = Buffer.from(hash, "hex");
  return expected.length === actual.length && timingSafeEqual(actual, expected);
}

export type Attempt = {
  identifier: string; password: string; ip: string; userAgent: string;
  locationStatus: string; latitude: number | null; longitude: number | null;
};

function describe(ua: string) {
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Other";
  const device = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "Other";
  return { browser, device };
}

export async function login(a: Attempt): Promise<{ status: "ok" | "unverified"; userId: number } | { status: "invalid" | "limit" }> {
  const pool = getPool();
  const { browser, device } = describe(a.userAgent);
  const phone = !a.identifier.includes("@");
  const [users] = await pool.execute<RowDataPacket[]>(
    `SELECT id, email, password_hash, email_verified_at FROM users WHERE ${phone ? "phone IN (?, ?, ?)" : "email = ?"} AND deleted_at IS NULL`,
    phone ? phoneVariants(a.identifier) : [a.identifier]);
  // A number shared by two accounts is ambiguous, so it signs in neither.
  const user = users.length === 1 ? users[0] : undefined;
  // Logged and limited by the account's email, so switching between email and phone gives no extra tries.
  const email: string = user?.email ?? a.identifier;
  // Record first, then count, so parallel guesses cannot pass the limit.
  const [log] = await pool.execute<ResultSetHeader>(
    `INSERT INTO login_logs (email, reason, ip_address, browser, device, user_agent, location_status, latitude, longitude)
     VALUES (?, 'invalid', ?, ?, ?, ?, ?, ?, ?)`,
    [email, a.ip, browser, device, a.userAgent.slice(0, 500), a.locationStatus, a.latitude, a.longitude]);
  const finish = (reason: string, userId: number | null, success: boolean) =>
    pool.execute("UPDATE login_logs SET reason = ?, user_id = ?, success = ? WHERE id = ?", [reason, userId, success, log.insertId]);

  const [count] = await pool.execute<RowDataPacket[]>(
    `SELECT COALESCE(SUM(email = ?), 0) AS by_email, COALESCE(SUM(ip_address = ?), 0) AS by_ip FROM login_logs
     WHERE success = 0 AND reason = 'invalid' AND created_at > UTC_TIMESTAMP() - INTERVAL 15 MINUTE AND (email = ? OR ip_address = ?)`,
    [email, a.ip, email, a.ip]);

  if (Number(count[0].by_email) > 5 || Number(count[0].by_ip) > 20) {
    await finish("limit", user?.id ?? null, false);
    return { status: "limit" };
  }
  // Hash even for an unknown email, so timing does not reveal which emails exist.
  const match = await passwordMatches(a.password, user?.password_hash ?? "");
  if (!user || !match) {
    await finish("invalid", user?.id ?? null, false);
    return { status: "invalid" };
  }
  const status = user.email_verified_at ? "ok" : "unverified";
  await finish(status, user.id, true);
  return { status, userId: Number(user.id) };
}

export async function createSession(userId: number) {
  const token = randomBytes(32).toString("base64url");
  await getPool().execute(
    "INSERT INTO sessions (user_id, token_hash, expires_at, created_by) VALUES (?, ?, UTC_TIMESTAMP() + INTERVAL 7 DAY, ?)",
    [userId, digest(token), userId]);
  (await cookies()).set(COOKIE, token, cookieOptions);
}

// Returns the signed-in user and moves the expiry to 7 days from this activity.
export async function getUser(): Promise<{ id: number; name: string } | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const pool = getPool();
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT u.id, u.full_name, s.id AS session_id, s.expires_at < UTC_TIMESTAMP() + INTERVAL 167 HOUR AS stale
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.deleted_at IS NULL AND s.expires_at > UTC_TIMESTAMP()
     AND u.deleted_at IS NULL AND u.email_verified_at IS NOT NULL`, [digest(token)]);
  if (!rows.length) return null;
  // Written at most once an hour per session, so polling viewers do not write on every request.
  if (Number(rows[0].stale)) await pool.execute("UPDATE sessions SET expires_at = UTC_TIMESTAMP() + INTERVAL 7 DAY WHERE id = ?", [rows[0].session_id]);
  return { id: Number(rows[0].id), name: String(rows[0].full_name) };
}

export async function destroySession() {
  const store = await cookies();
  const token = store.get(COOKIE)?.value;
  if (token) {
    await getPool().execute(
      "UPDATE sessions SET deleted_at = UTC_TIMESTAMP(), deleted_by = user_id WHERE token_hash = ? AND deleted_at IS NULL", [digest(token)]);
  }
  store.delete(COOKIE);
}

export async function loginHistory(userId: number) {
  const [rows] = await getPool().execute<RowDataPacket[]>(
    `SELECT id, success, browser, device, ip_address, location_status, latitude, longitude, created_at
     FROM login_logs WHERE user_id = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT 10`, [userId]);
  return rows;
}
