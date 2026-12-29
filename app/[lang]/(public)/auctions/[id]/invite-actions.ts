"use server";

import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { after } from "next/server";
import { getPool } from "@/lib/db";
import { toLang } from "@/lib/email-templates";
import { mailJob } from "@/lib/mail-queue";
import { getPublic } from "@/lib/public";
import { getUser } from "@/lib/session";

export type InviteResult = "sent" | "already" | "limit" | "invalid" | null;

export async function inviteByEmail(auctionId: number, lang: string, _previous: InviteResult, form: FormData): Promise<InviteResult> {
  const user = await getUser();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!user || !Number.isSafeInteger(auctionId) || email.length > 190 || !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)) return "invalid";
  const auction = await getPublic(auctionId, user.id);
  if (!auction || !auction.published || (!auction.live && auction.startsAt <= new Date())) return "invalid";
  const pool = getPool();
  // At most 5 in ten minutes and 20 a day per person, and 3 a day to one address.
  const [count] = await pool.execute<RowDataPacket[]>(
    `SELECT COALESCE(SUM(inviter_id = ? AND created_at > NOW() - INTERVAL 10 MINUTE), 0) AS recent,
       COALESCE(SUM(inviter_id = ?), 0) AS day, COALESCE(SUM(email = ?), 0) AS target
     FROM auction_invitations WHERE created_at > NOW() - INTERVAL 1 DAY AND (inviter_id = ? OR email = ?)`,
    [user.id, user.id, email, user.id, email]);
  if (Number(count[0].recent) >= 5 || Number(count[0].day) >= 20 || Number(count[0].target) >= 3) return "limit";
  // An address that declined is not invited again.
  const [declined] = await pool.execute<RowDataPacket[]>(
    "SELECT id FROM auction_invitations WHERE email = ? AND declined_at IS NOT NULL LIMIT 1", [email]);
  if (declined[0]) return "sent";
  const [made] = await pool.execute<ResultSetHeader>(
    "INSERT IGNORE INTO auction_invitations (auction_id, inviter_id, email, created_by) VALUES (?, ?, ?, ?)",
    [auctionId, user.id, email, user.id]);
  if (!made.affectedRows) return "already";
  await pool.execute(
    `INSERT IGNORE INTO email_queue (recipient_email, type, auction_id, ref_id, lang, dedupe_key, scheduled_at, next_attempt_at, created_by)
     VALUES (?, 'invite', ?, ?, ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP(), ?)`,
    [email, auctionId, made.insertId, toLang(lang), `invite:${made.insertId}`, user.id]);
  after(() => mailJob(async () => {}));
  return "sent";
}
