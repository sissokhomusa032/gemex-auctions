import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { getPool } from "./db";
import { buildEmail, toLang, type MailType } from "./email-templates";
import { describeError, logEmail, sendLogged } from "./mail-log";
import { appUrl, linkToken } from "./links";
import { formatTzs } from "./money";
import { loadWin, winnerLink } from "./winners";

const MAX_ATTEMPTS = 6;
const columns = "(user_id, recipient_email, type, auction_id, ref_id, lang, dedupe_key, event_at, scheduled_at, next_attempt_at)";
// Active subscriptions of verified users.
const subscribers = `FROM notifications n JOIN users u ON u.id = n.user_id AND u.deleted_at IS NULL AND u.email_verified_at IS NOT NULL
  JOIN auctions a ON a.id = n.auction_id`;
const stamp = "DATE_FORMAT(a.starts_at, '%Y%m%d%H%i')";

// Safe to run any number of times: the unique key stops duplicates, and past reminders are never added.
export async function planReminders() {
  const pool = getPool();
  // Pending reminders for an old time, or a hidden or deleted auction, are cancelled.
  await pool.execute(
    `UPDATE email_queue q JOIN auctions a ON a.id = q.auction_id SET q.status = 'cancelled'
     WHERE q.status = 'pending' AND q.type IN ('r3','r1')
     AND (a.deleted_at IS NOT NULL OR a.published_at IS NULL OR q.event_at <> a.starts_at)`);
  for (const [type, hours] of [["r3", 72], ["r1", 24]] as const) {
    await pool.execute(
      `INSERT INTO email_queue ${columns}
       SELECT n.user_id, u.email, '${type}', a.id, 0, n.lang, CONCAT('${type}:', n.id, ':', ${stamp}), a.starts_at,
         a.starts_at - INTERVAL ${hours} HOUR, a.starts_at - INTERVAL ${hours} HOUR
       ${subscribers}
       WHERE n.deleted_at IS NULL AND a.deleted_at IS NULL AND a.published_at IS NOT NULL
         AND a.starts_at - INTERVAL ${hours} HOUR > UTC_TIMESTAMP()
         AND NOT EXISTS (SELECT 1 FROM live_sessions s WHERE s.auction_id = a.id AND s.started_at >= a.starts_at - INTERVAL 1 DAY)
       ON DUPLICATE KEY UPDATE status = IF(email_queue.status = 'cancelled', 'pending', email_queue.status)`);
  }
}

export async function queueNew(auctionIds: number[]) {
  await getPool().query(
    `INSERT IGNORE INTO email_queue ${columns}
     SELECT u.id, u.email, 'new', a.id, 0, COALESCE((SELECT n.lang FROM notifications n WHERE n.user_id = u.id ORDER BY n.id DESC LIMIT 1), 'en'), CONCAT('new:', a.id, ':', u.id), a.starts_at, UTC_TIMESTAMP(), UTC_TIMESTAMP()
     FROM users u JOIN auctions a ON a.id = (SELECT x.id FROM auctions x WHERE x.id IN (?) AND x.deleted_at IS NULL
       AND x.published_at IS NOT NULL AND x.starts_at > UTC_TIMESTAMP() ORDER BY x.starts_at LIMIT 1)
     WHERE u.deleted_at IS NULL AND u.email_verified_at IS NOT NULL AND u.role <> 'auctioneer'
       AND NOT EXISTS (SELECT 1 FROM email_optouts o WHERE o.user_id = u.id)
       AND NOT EXISTS (SELECT 1 FROM email_queue q WHERE q.user_id = u.id AND q.type = 'new' AND q.created_at > UTC_TIMESTAMP() - INTERVAL 1 DAY)`,
    [auctionIds]);
}

// Called when the auctioneer really starts the broadcast. Pause and resume keep the same session, so one email each.
export async function queueLive(sessionId: number) {
  await getPool().execute(
    `INSERT IGNORE INTO email_queue ${columns}
     SELECT n.user_id, u.email, 'live', a.id, s.id, n.lang, CONCAT('live:', n.id, ':', s.id), a.starts_at, UTC_TIMESTAMP(), UTC_TIMESTAMP()
     ${subscribers} JOIN live_sessions s ON s.auction_id = a.id
     WHERE s.id = ? AND s.status = 'live' AND n.deleted_at IS NULL AND a.deleted_at IS NULL AND a.published_at IS NOT NULL`, [sessionId]);
}

export async function queueScheduleChange(auctionId: number, previous: Date) {
  await getPool().execute(
    `INSERT IGNORE INTO email_queue (user_id, recipient_email, type, auction_id, ref_id, lang, dedupe_key, event_at, scheduled_at, next_attempt_at, previous_at)
     SELECT n.user_id, u.email, 'changed', a.id, 0, n.lang, CONCAT('changed:', n.id, ':', ${stamp}, ':', UNIX_TIMESTAMP()),
       a.starts_at, UTC_TIMESTAMP(), UTC_TIMESTAMP(), ?
     ${subscribers}
     WHERE a.id = ? AND n.deleted_at IS NULL AND a.deleted_at IS NULL AND a.published_at IS NOT NULL AND a.starts_at > UTC_TIMESTAMP()`,
    [previous, auctionId]);
}

// For auctions that were just deleted while published and still upcoming.
export async function queueCancelled(auctionIds: number[]) {
  if (!auctionIds.length) return;
  await getPool().query(
    `INSERT IGNORE INTO email_queue ${columns}
     SELECT n.user_id, u.email, 'cancelled', a.id, 0, n.lang, CONCAT('cancelled:', n.id), a.starts_at, UTC_TIMESTAMP(), UTC_TIMESTAMP()
     ${subscribers}
     WHERE a.id IN (?) AND n.deleted_at IS NULL AND a.deleted_at IS NOT NULL AND a.published_at IS NOT NULL AND a.starts_at > UTC_TIMESTAMP()`,
    [auctionIds]);
}

// One congratulation for each confirmed result, from the day this queue was installed.
export async function queueWinners() {
  await getPool().execute(
    `INSERT IGNORE INTO email_queue ${columns}
     SELECT u.id, u.email, 'winner', w.auction_id, w.id,
       COALESCE((SELECT n.lang FROM notifications n WHERE n.user_id = u.id AND n.auction_id = w.auction_id LIMIT 1), 'en'),
       CONCAT('winner:', w.id), NULL, UTC_TIMESTAMP(), UTC_TIMESTAMP()
     FROM live_lot_results w JOIN users u ON u.id = w.winner_user_id AND u.deleted_at IS NULL
     WHERE w.deleted_at IS NULL
       AND w.confirmed_at >= (SELECT m.created_at FROM schema_migrations m WHERE m.id = '0041_email_queue')`);
}

async function recordInvitationOutcomes() {
  const pool = getPool();
  await pool.execute(
    `UPDATE auction_invitations i JOIN users u ON u.email = i.email AND u.deleted_at IS NULL
     SET i.registered_user_id = u.id, i.registered_at = u.created_at
     WHERE i.registered_user_id IS NULL AND i.deleted_at IS NULL`);
  await pool.execute(
    `UPDATE auction_invitations i SET i.participated_at = UTC_TIMESTAMP()
     WHERE i.participated_at IS NULL AND i.registered_user_id IS NOT NULL AND i.deleted_at IS NULL
     AND (EXISTS (SELECT 1 FROM live_bids b WHERE b.auction_id = i.auction_id AND b.user_id = i.registered_user_id)
       OR EXISTS (SELECT 1 FROM live_participants p JOIN live_sessions s ON s.id = p.session_id
                  WHERE s.auction_id = i.auction_id AND p.user_id = i.registered_user_id))`);
}

// Returns null when the email must no longer be sent.
async function compose(q: RowDataPacket) {
  const pool = getPool();
  const type = String(q.type) as MailType;
  const lang = toLang(q.lang);
  const base = appUrl();
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT a.id, a.title, a.location, a.starts_at, a.published_at, a.deleted_at,
       a.starts_at > UTC_TIMESTAMP() AS upcoming,
       (SELECT MAX(m.id) FROM media m WHERE m.auction_id = a.id AND m.kind = 'banner' AND m.deleted_at IS NULL) AS banner_id
     FROM auctions a WHERE a.id = ?`, [q.auction_id]);
  const a = rows[0];
  if (!a) return null;
  const open = a.deleted_at === null && a.published_at !== null;
  // Images are only served for published auctions.
  const common = { type, lang, title: String(a.title), startsAt: a.starts_at as Date, location: String(a.location), base,
    url: `${base}/${lang}/auctions/${a.id}`, bannerUrl: open && a.banner_id ? `${base}/api/media/${a.banner_id}` : undefined,
    previousAt: q.previous_at as Date | null };

  if (type === "winner") {
    const win = await loadWin(Number(q.ref_id), lang);
    if (!win) return null;
    return buildEmail({ ...common, win, amount: formatTzs(win.amount, lang), url: await winnerLink(win.resultId, lang) });
  }

  if (type === "invite") {
    const [found] = await pool.execute<RowDataPacket[]>(
      `SELECT i.id, u.full_name FROM auction_invitations i JOIN users u ON u.id = i.inviter_id
       WHERE i.id = ? AND i.deleted_at IS NULL AND i.declined_at IS NULL`, [q.ref_id]);
    if (!found[0] || !open || !Number(a.upcoming)) return null;
    const token = linkToken("invite", Number(found[0].id));
    return buildEmail({ ...common, inviter: String(found[0].full_name), url: `${base}/api/invite/${token}?lang=${lang}`,
      stopUrl: `${base}/${lang}/unsubscribe/${token}?invite=1` });
  }

  if (type === "new") {
    const [out] = await pool.execute<RowDataPacket[]>("SELECT user_id FROM email_optouts WHERE user_id = ?", [q.user_id]);
    if (out[0] || !open || !Number(a.upcoming)) return null;
    const stopUrl = `${base}/${lang}/news/${linkToken("news", Number(q.user_id))}`;
    return { ...buildEmail({ ...common, stopUrl }), list: { unsubscribe: stopUrl } };
  }

  const [subs] = await pool.execute<RowDataPacket[]>(
    "SELECT id FROM notifications WHERE user_id = ? AND auction_id = ? AND deleted_at IS NULL", [q.user_id, q.auction_id]);
  // The confirmation is only true while the reminders are still off.
  if (type === "stopped") return !subs[0] && open ? buildEmail(common) : null;
  if (!subs[0]) return null;
  const sameTime = q.event_at && (q.event_at as Date).getTime() === (a.starts_at as Date).getTime();
  if ((type === "r3" || type === "r1") && !(open && sameTime && Number(a.upcoming))) return null;
  if (type === "changed" && !(open && sameTime && Number(a.upcoming))) return null;
  if (type === "cancelled" && a.deleted_at === null) return null;
  if (type === "live") {
    const [live] = await pool.execute<RowDataPacket[]>(
      "SELECT id FROM live_sessions WHERE id = ? AND status IN ('live','paused')", [q.ref_id]);
    if (!live[0] || !open) return null;
  }
  return buildEmail({ ...common, url: type === "cancelled" ? `${base}/${lang}` : common.url,
    stopUrl: `${base}/${lang}/unsubscribe/${linkToken("unsub", Number(subs[0].id))}` });
}

async function deliver(mail: Transporter, q: RowDataPacket) {
  const pool = getPool();
  // Only one worker can move a row from pending to sending.
  const [claim] = await pool.execute<ResultSetHeader>(
    "UPDATE email_queue SET status = 'sending', locked_at = UTC_TIMESTAMP(), attempts = attempts + 1 WHERE id = ? AND status = 'pending'", [q.id]);
  if (!claim.affectedRows) return null;
  const attempts = Number(q.attempts) + 1;
  const record = (outcome: string, error: string | null) => pool.execute(
    "INSERT INTO email_attempts (queue_id, outcome, error) VALUES (?, ?, ?)", [q.id, outcome, error]);
  try {
    const [bad] = await pool.execute<RowDataPacket[]>(
      "SELECT id FROM email_queue WHERE recipient_email = ? AND status = 'failed' AND last_error LIKE 'invalid:%' LIMIT 1", [q.recipient_email]);
    const message = bad[0] ? null : await compose(q);
    if (!message) {
      await pool.execute("UPDATE email_queue SET status = 'cancelled' WHERE id = ?", [q.id]);
      return null;
    }
    await sendLogged(mail, q.user_id === null ? null : Number(q.user_id), {
      from: { name: process.env.MAIL_FROM_NAME ?? "GemEx Auctions", address: String(process.env.MAIL_USERNAME) },
      replyTo: process.env.MAIL_REPLY_TO,
      to: String(q.recipient_email),
      ...message,
    });
    await pool.execute("UPDATE email_queue SET status = 'sent', sent_at = UTC_TIMESTAMP(), last_error = NULL WHERE id = ?", [q.id]);
    await record("sent", null);
    return true;
  } catch (error) {
    const e = error as { code?: string; responseCode?: number };
    const invalid = e.code === "EENVELOPE" || [550, 551, 553].includes(e.responseCode ?? 0);
    const reason = `${invalid ? "invalid" : "temporary"}: ${e.code ?? "error"} ${e.responseCode ?? ""}`.trim();
    const failed = invalid || attempts >= MAX_ATTEMPTS;
    // Backoff: 5, 10, 20, 40 and 80 minutes.
    await pool.execute(
      `UPDATE email_queue SET status = ?, last_error = ?, next_attempt_at = UTC_TIMESTAMP() + INTERVAL ? MINUTE WHERE id = ?`,
      [failed ? "failed" : "pending", reason, 5 * 2 ** (attempts - 1), q.id]);
    // Failures before the SMTP call (for example while building the email) are logged too.
    if (!(error as { logged?: boolean }).logged) {
      await logEmail(q.user_id === null ? null : Number(q.user_id), String(q.recipient_email), `[${q.type}]`, "failed", describeError(error));
    }
    await record("failed", reason);
    console.error("Email failed:", reason);
    return false;
  }
}

export async function processQueue(budgetMs = 20000) {
  const { MAIL_HOST, MAIL_PORT, MAIL_SECURE, MAIL_USERNAME, MAIL_PASSWORD } = process.env;
  if (!MAIL_HOST || !MAIL_USERNAME || !MAIL_PASSWORD) throw new Error("Mail is not configured");
  appUrl();
  const pool = getPool();
  const started = Date.now();
  // A send that stopped half way may already have left, so it is not sent again.
  await pool.execute(
    `UPDATE email_queue SET status = 'failed', last_error = 'interrupted'
     WHERE status = 'sending' AND locked_at < UTC_TIMESTAMP() - INTERVAL 10 MINUTE`);
  // Auction reminders may be up to 24 hours late (the Vercel scheduler runs once a day); live alerts 6 hours.
  await pool.execute(
    `UPDATE email_queue SET status = 'cancelled', last_error = 'missed'
     WHERE status = 'pending' AND attempts = 0 AND ((type IN ('r3','r1') AND scheduled_at < UTC_TIMESTAMP() - INTERVAL 24 HOUR)
       OR (type = 'live' AND scheduled_at < UTC_TIMESTAMP() - INTERVAL 6 HOUR))`);
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT * FROM email_queue WHERE status = 'pending' AND next_attempt_at <= UTC_TIMESTAMP() AND deleted_at IS NULL
     ORDER BY FIELD(type, 'live', 'winner') = 0, next_attempt_at LIMIT 100`);
  const mail = nodemailer.createTransport({ host: MAIL_HOST, port: Number(MAIL_PORT), secure: MAIL_SECURE === "true",
    auth: { user: MAIL_USERNAME, pass: MAIL_PASSWORD } });
  let sent = 0, failed = 0;
  for (const row of rows) {
    if (Date.now() - started > budgetMs) break;
    const result = await deliver(mail, row);
    if (result === true) sent++;
    if (result === false) failed++;
  }
  return { sent, failed };
}

// One scheduler run.
export async function runEmailJobs() {
  await planReminders();
  await queueWinners();
  await recordInvitationOutcomes();
  return processQueue(40000);
}

// For use after a user action: a mail problem must never break the action itself.
export async function mailJob(work: () => Promise<unknown>) {
  try {
    await work();
    await processQueue();
  } catch (error) {
    console.error("Email job failed:", (error as { code?: string }).code ?? (error as Error).message);
  }
}
