import "server-only";
import { createCipheriv, createDecipheriv, createHmac, randomBytes, randomInt, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import nodemailer from "nodemailer";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { getPool } from "./db";
import { buildCodeEmail } from "./email-account";
import { getDictionary } from "./i18n";
import { describeError, logEmail, sendLogged } from "./mail-log";
import { phoneVariants } from "./validation";

export const TERMS_VERSION = "draft-1";

const key = () => {
  const value = Buffer.from(process.env.DATA_KEY ?? "", "base64");
  if (value.length !== 32) throw new Error("DATA_KEY is not configured");
  return value;
};
const hmac = (value: string) => createHmac("sha256", key()).update(value).digest("hex");

export const nidaHash = hmac;

export function decryptNida(value: string | null) {
  if (!value) return "";
  try {
    const data = Buffer.from(value, "base64");
    const decipher = createDecipheriv("aes-256-gcm", key(), data.subarray(0, 12));
    decipher.setAuthTag(data.subarray(12, 28));
    return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString("utf8");
  } catch {
    return "";
  }
}

// True when another account already uses this number, in any spelling.
export async function phoneTaken(phone: string, exceptId = 0) {
  const [rows] = await getPool().execute<RowDataPacket[]>(
    "SELECT id FROM users WHERE phone IN (?, ?, ?) AND id <> ? LIMIT 1", [...phoneVariants(phone), exceptId]);
  return rows.length > 0;
}

export function encryptNida(value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const hash = (await promisify(scrypt)(password, salt, 64)) as Buffer;
  return `scrypt:${salt.toString("hex")}:${hash.toString("hex")}`;
}

export type NewAccount = { name: string; phone: string; email: string; nida: string; password: string; ip: string };

export async function createAccount(a: NewAccount): Promise<number | "exists" | "limit"> {
  const passwordHash = await hashPassword(a.password);
  // At most 5 new accounts from one address per hour.
  const [recent] = await getPool().execute<RowDataPacket[]>(
    "SELECT COUNT(*) AS total FROM terms_acceptances WHERE ip_address = ? AND accepted_at > UTC_TIMESTAMP() - INTERVAL 1 HOUR", [a.ip]);
  if (Number(recent[0].total) >= 5) return "limit";
  if (await phoneTaken(a.phone)) return "exists";
  const db = await getPool().getConnection();
  try {
    await db.beginTransaction();
    const [user] = await db.execute<ResultSetHeader>(
      "INSERT INTO users (full_name, phone, email, nida_encrypted, nida_hash, password_hash) VALUES (?, ?, ?, ?, ?, ?)",
      [a.name, a.phone, a.email, encryptNida(a.nida), nidaHash(a.nida), passwordHash],
    );
    await db.execute(
      "INSERT INTO terms_acceptances (user_id, terms_version, accepted_at, ip_address, created_by) VALUES (?, ?, UTC_TIMESTAMP(), ?, ?)",
      [user.insertId, TERMS_VERSION, a.ip, user.insertId],
    );
    await db.commit();
    return user.insertId;
  } catch (error) {
    await db.rollback();
    if ((error as { code?: string }).code === "ER_DUP_ENTRY") return "exists";
    throw error;
  } finally {
    db.release();
  }
}

// Seconds left before a new code may be sent: 60 after the last one.
export async function resendWait(userId: number): Promise<number> {
  // Codes whose email failed (deleted without deleted_by) are not counted.
  const [rows] = await getPool().execute<RowDataPacket[]>(
    `SELECT COUNT(*) AS sent, TIMESTAMPDIFF(SECOND, MAX(created_at), UTC_TIMESTAMP()) AS age FROM email_otps
     WHERE user_id = ? AND created_at > UTC_TIMESTAMP() - INTERVAL 24 HOUR AND (deleted_at IS NULL OR deleted_by IS NOT NULL)`, [userId]);
  const sent = Number(rows[0].sent);
  return sent ? Math.max(0, 60 - Number(rows[0].age)) : 0;
}

export async function sendCode(userId: number, lang: string, reset = false): Promise<"sent" | "wait" | "mail" | "expired"> {
  // One send at a time per user, so quick double requests cannot skip the wait.
  const db = await getPool().getConnection();
  const name = `gemex_otp_${userId}`;
  try {
    const [lock] = await db.query<RowDataPacket[]>("SELECT GET_LOCK(?, 0) AS ok", [name]);
    if (Number(lock[0].ok) !== 1) return "wait";
    try {
      return await deliverCode(userId, lang, reset);
    } finally {
      await db.query("SELECT RELEASE_LOCK(?)", [name]);
    }
  } finally {
    db.release();
  }
}

async function deliverCode(userId: number, lang: string, reset: boolean): Promise<"sent" | "wait" | "mail" | "expired"> {
  const pool = getPool();
  const [users] = await pool.execute<RowDataPacket[]>(
    "SELECT email FROM users WHERE id = ? AND (? = 1 OR email_verified_at IS NULL) AND deleted_at IS NULL", [userId, reset ? 1 : 0]);
  if (!users.length) return "expired";

  // At most 5 codes a day for a password reset, so the code cannot be guessed by asking again and again.
  if (reset) {
    const [day] = await pool.execute<RowDataPacket[]>(
      "SELECT COUNT(*) AS total FROM email_otps WHERE user_id = ? AND created_at > UTC_TIMESTAMP() - INTERVAL 24 HOUR", [userId]);
    if (Number(day[0].total) >= 5) return "wait";
  }

  if ((await resendWait(userId)) > 0) return "wait";

  await pool.execute(
    "UPDATE email_otps SET deleted_at = UTC_TIMESTAMP(), deleted_by = ? WHERE user_id = ? AND deleted_at IS NULL", [userId, userId]);
  const code = String(randomInt(1_000_000)).padStart(6, "0");
  const [otp] = await pool.execute<ResultSetHeader>(
    "INSERT INTO email_otps (user_id, code_hash, expires_at, created_by) VALUES (?, ?, UTC_TIMESTAMP() + INTERVAL 10 MINUTE, ?)",
    [userId, hmac(`${userId}:${code}`), userId]);

  const d = getDictionary(lang);
  const t = reset ? { subject: d.reset.mailSubject, body: d.reset.mailBody, expiry: d.reset.mailExpiry } : d.email;
  try {
    const { MAIL_HOST, MAIL_PORT, MAIL_SECURE, MAIL_USERNAME, MAIL_PASSWORD, MAIL_FROM_NAME, MAIL_REPLY_TO } = process.env;
    if (!MAIL_HOST || !MAIL_USERNAME || !MAIL_PASSWORD) throw new Error("Mail is not configured");
    await sendLogged(nodemailer
      .createTransport({ host: MAIL_HOST, port: Number(MAIL_PORT), secure: MAIL_SECURE === "true", auth: { user: MAIL_USERNAME, pass: MAIL_PASSWORD } }), userId, {
        from: { name: MAIL_FROM_NAME ?? "GemEx Auctions", address: MAIL_USERNAME },
        replyTo: MAIL_REPLY_TO,
        to: String(users[0].email),
        ...buildCodeEmail({ lang, subject: t.subject, body: t.body, expiry: t.expiry, code }),
      });
    return "sent";
  } catch (error) {
    console.error("Mail failed:", (error as { code?: string }).code);
    if (!(error as { logged?: boolean }).logged) await logEmail(userId, String(users[0].email), t.subject, "failed", describeError(error));
    await pool.execute("UPDATE email_otps SET deleted_at = UTC_TIMESTAMP() WHERE id = ?", [otp.insertId]);
    return "mail";
  }
}

export async function verifyCode(userId: number, code: string): Promise<"ok" | "wrong" | "expired"> {
  const pool = getPool();
  const [rows] = await pool.execute<RowDataPacket[]>(
    "SELECT id, code_hash FROM email_otps WHERE user_id = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT 1", [userId]);
  if (!rows.length) return "expired";

  // Count the attempt first so parallel requests cannot pass the limit.
  const [attempt] = await pool.execute<ResultSetHeader>(
    "UPDATE email_otps SET attempts = attempts + 1 WHERE id = ? AND attempts < 5 AND deleted_at IS NULL AND expires_at > UTC_TIMESTAMP()", [rows[0].id]);
  if (!attempt.affectedRows) return "expired";
  if (!timingSafeEqual(Buffer.from(rows[0].code_hash), Buffer.from(hmac(`${userId}:${code}`)))) return "wrong";

  const [used] = await pool.execute<ResultSetHeader>(
    "UPDATE email_otps SET deleted_at = UTC_TIMESTAMP(), deleted_by = ? WHERE id = ? AND deleted_at IS NULL", [userId, rows[0].id]);
  if (!used.affectedRows) return "expired";
  await pool.execute("UPDATE users SET email_verified_at = COALESCE(email_verified_at, UTC_TIMESTAMP()), updated_by = ? WHERE id = ?", [userId, userId]);
  return "ok";
}

export async function findUserId(email: string): Promise<number | null> {
  const [rows] = await getPool().execute<RowDataPacket[]>("SELECT id FROM users WHERE email = ? AND deleted_at IS NULL", [email]);
  return rows[0] ? Number(rows[0].id) : null;
}

// Saves the new password and signs the person out everywhere.
export async function setPassword(userId: number, password: string) {
  const hash = await hashPassword(password);
  await getPool().execute("UPDATE users SET password_hash = ?, updated_by = ? WHERE id = ?", [hash, userId, userId]);
  await getPool().execute(
    "UPDATE sessions SET deleted_at = UTC_TIMESTAMP(), deleted_by = ? WHERE user_id = ? AND deleted_at IS NULL", [userId, userId]);
}

// Signed cookie that remembers who is verifying (30 minutes).
export const pendingToken = (userId: number) => {
  const value = `${userId}.${Date.now() + 30 * 60 * 1000}`;
  return `${value}.${hmac(value)}`;
};

export function readPending(token: string): number | null {
  const [id, expires, signature] = token.split(".");
  if (!signature || Number(expires) < Date.now()) return null;
  const good = hmac(`${id}.${expires}`);
  return signature.length === good.length && timingSafeEqual(Buffer.from(signature), Buffer.from(good)) ? Number(id) : null;
}
