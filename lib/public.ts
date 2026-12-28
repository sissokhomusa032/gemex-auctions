import "server-only";
import nodemailer from "nodemailer";
import type { RowDataPacket } from "mysql2/promise";
import { getPool } from "./db";
import { getDictionary } from "./i18n";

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

async function send(column: "remind_24_sent_at" | "remind_1_sent_at", from: number, to: number) {
  const pool = getPool();
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT n.id, n.lang, u.email, a.id AS auction_id, a.title, a.location, a.starts_at
     FROM notifications n JOIN users u ON u.id = n.user_id JOIN auctions a ON a.id = n.auction_id
     WHERE n.deleted_at IS NULL AND n.${column} IS NULL AND u.deleted_at IS NULL AND u.email_verified_at IS NOT NULL
     AND a.deleted_at IS NULL AND a.published_at IS NOT NULL
     AND a.starts_at > UTC_TIMESTAMP() + INTERVAL ${from} HOUR AND a.starts_at <= UTC_TIMESTAMP() + INTERVAL ${to} HOUR
     LIMIT 50`);
  const { MAIL_HOST, MAIL_PORT, MAIL_SECURE, MAIL_USERNAME, MAIL_PASSWORD, MAIL_FROM_NAME, MAIL_REPLY_TO, APP_URL } = process.env;
  if (!MAIL_HOST || !MAIL_USERNAME || !MAIL_PASSWORD) throw new Error("Mail is not configured");
  const mail = nodemailer.createTransport({ host: MAIL_HOST, port: Number(MAIL_PORT), secure: MAIL_SECURE === "true", auth: { user: MAIL_USERNAME, pass: MAIL_PASSWORD } });

  let sent = 0;
  let failed = 0;
  for (const row of rows) {
    // Mark first, so the same reminder is never sent twice.
    await pool.execute(`UPDATE notifications SET ${column} = UTC_TIMESTAMP() WHERE id = ?`, [row.id]);
    const t = getDictionary(row.lang).public;
    const date = new Intl.DateTimeFormat(row.lang, { dateStyle: "full", timeStyle: "short", timeZone: "Africa/Dar_es_Salaam" });
    try {
      await mail.sendMail({
        from: { name: MAIL_FROM_NAME ?? "GemEx Auctions", address: MAIL_USERNAME },
        replyTo: MAIL_REPLY_TO,
        to: String(row.email),
        subject: `${t.mailSubject} ${row.title}`,
        text: `${t.mailBody}\n\n${row.title}\n${date.format(row.starts_at)}\n${row.location}\n\n${APP_URL ?? ""}/${row.lang}/auctions/${row.auction_id}`,
      });
      sent++;
    } catch (error) {
      console.error("Reminder failed:", (error as { code?: string }).code);
      // Clear the mark so the next run tries again.
      await pool.execute(`UPDATE notifications SET ${column} = NULL WHERE id = ?`, [row.id]);
      failed++;
    }
  }
  return { sent, failed };
}

export async function sendReminders() {
  const db = await getPool().getConnection();
  let locked = false;
  try {
    const [rows] = await db.query<RowDataPacket[]>("SELECT GET_LOCK('gemex_reminders', 0) AS ok");
    locked = Number(rows[0].ok) === 1;
    if (!locked) return { busy: true };
    return { day: await send("remind_24_sent_at", 1, 24), hour: await send("remind_1_sent_at", 0, 1) };
  } finally {
    if (locked) await db.query("SELECT RELEASE_LOCK('gemex_reminders')");
    db.release();
  }
}
