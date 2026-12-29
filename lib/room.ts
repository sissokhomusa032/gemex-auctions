import "server-only";
import { RoomServiceClient } from "livekit-server-sdk";
import type { RowDataPacket } from "mysql2/promise";
import { shared } from "./cache";
import { getPool } from "./db";
import { isLocale } from "./i18n";
import { livekitConfig } from "./livekit";
import { listLots } from "./lots";

const rows = async (sql: string, values: (string | number | null)[]) =>
  (await getPool().execute<RowDataPacket[]>(sql, values))[0];
const run = (sql: string, values: (string | number | null)[]) => getPool().execute(sql, values);
const iso = (value: Date | null) => (value ? value.toISOString() : null);

// The optional category of the auction itself. The column name comes from a fixed list.
export async function auctionCategory(auctionId: number, lang: string) {
  const [r] = await rows(
    `SELECT c.name_${isLocale(lang) ? lang : "en"} AS name FROM auctions a JOIN auction_categories c ON c.id = a.category_id WHERE a.id = ?`, [auctionId]);
  return r ? String(r.name) : null;
}

// What this user may do in this session. Always read fresh; never cached.
export async function access(sessionId: number, userId: number) {
  const [r] = await rows(
    `SELECT s.auction_id, s.status, s.room_name, s.started_at, a.created_by, a.published_at,
       (SELECT COUNT(*) FROM live_moderators m WHERE m.auction_id = a.id AND m.user_id = ? AND m.deleted_at IS NULL) AS moderator,
       p.blocked_at
     FROM live_sessions s JOIN auctions a ON a.id = s.auction_id
     LEFT JOIN live_participants p ON p.session_id = s.id AND p.user_id = ? AND p.deleted_at IS NULL
     WHERE s.id = ? AND s.deleted_at IS NULL AND a.deleted_at IS NULL`, [userId, userId, sessionId]);
  if (!r) return null;
  const isOwner = Number(r.created_by) === userId;
  if (!isOwner && !r.published_at) return null;
  return {
    auctionId: Number(r.auction_id), ownerId: Number(r.created_by), status: String(r.status), room: String(r.room_name),
    startedAt: iso(r.started_at), isOwner, canModerate: isOwner || Number(r.moderator) > 0,
    blocked: !isOwner && Boolean(r.blocked_at),
  };
}
export type Access = NonNullable<Awaited<ReturnType<typeof access>>>;

// One row per user and session. Rejoining keeps the first join time and any block.
export async function joinParticipant(sessionId: number, userId: number) {
  await run(
    `INSERT INTO live_participants (session_id, user_id, identity, name, role, joined_at, created_by)
     SELECT ?, u.id, CONCAT('viewer-', u.id), u.full_name,
       IF(EXISTS (SELECT 1 FROM live_moderators m JOIN live_sessions s ON s.auction_id = m.auction_id
          WHERE s.id = ? AND m.user_id = u.id AND m.deleted_at IS NULL), 'moderator', 'viewer'), UTC_TIMESTAMP(), u.id
     FROM users u WHERE u.id = ?
     ON DUPLICATE KEY UPDATE live_participants.left_at = NULL,
       live_participants.joined_at = COALESCE(live_participants.joined_at, UTC_TIMESTAMP()), live_participants.deleted_at = NULL`,
    [sessionId, sessionId, userId]);
  // Durable join audit; webhook connections are additionally recorded per participant_sid in live_visits.
  await run("INSERT INTO live_events (session_id, user_id, action, created_by) VALUES (?, ?, 'viewer_joined', ?)",
    [sessionId, userId, userId]).catch(() => {});
}

export async function leaveParticipant(sessionId: number, userId: number) {
  await run(
    `INSERT INTO live_events (session_id, user_id, action, created_by)
     SELECT session_id, user_id, 'viewer_left', user_id FROM live_participants WHERE session_id = ? AND user_id = ? AND left_at IS NULL`,
    [sessionId, userId]);
  await run("UPDATE live_participants SET left_at = UTC_TIMESTAMP(), updated_by = ? WHERE session_id = ? AND user_id = ?",
    [userId, sessionId, userId]);
}

// Records that a signed-in viewer is on the page. The first time is kept in created_at.
export const markPresent = (sessionId: number, userId: number, mode: "livekit" | "hls" = "livekit") => run(
  `INSERT INTO live_viewer_heartbeats (session_id, user_id, last_seen_at, delivery_mode, created_by)
   VALUES (?, ?, UTC_TIMESTAMP(), ?, ?)
   ON DUPLICATE KEY UPDATE last_seen_at = UTC_TIMESTAMP(), delivery_mode = VALUES(delivery_mode), updated_by = VALUES(created_by)`,
  [sessionId, userId, mode, userId]);

// Takes them off the live viewer count without erasing that they attended.
const markGone = (sessionId: number, userId: number) => run(
  "UPDATE live_viewer_heartbeats SET last_seen_at = UTC_TIMESTAMP() - INTERVAL 21 SECOND WHERE session_id = ? AND user_id = ?",
  [sessionId, userId]).catch(() => {});

export async function roomState(sessionId: number, a: Access, lang: string, version = 0) {
  // Everyone shares one copy of the room. Only moderators load the list of people.
  const [common, participants] = await Promise.all([
    shared(`room:${sessionId}:${lang}:v${version}`, () => sharedRoom(sessionId, a.auctionId, lang)),
    a.canModerate ? listParticipants(sessionId) : [],
  ]);
  return { ...common, startedAt: a.startedAt, participants };
}
export type RoomData = Awaited<ReturnType<typeof roomState>>;

async function listParticipants(sessionId: number) {
  const people = await rows(
    `SELECT user_id, name, left_at, blocked_at FROM live_participants
     WHERE session_id = ? AND deleted_at IS NULL ORDER BY left_at IS NOT NULL, name LIMIT 500`, [sessionId]);
  return people.map((p) => ({ userId: Number(p.user_id), name: String(p.name), online: !p.left_at, blocked: Boolean(p.blocked_at) }));
}

async function sharedRoom(sessionId: number, auctionId: number, lang: string) {
  // Recent heartbeats give a live viewer count without a database write from every state poll.
  // LiveKit webhook visits and live_participants remain the durable attendance audit.
  const [present] = await rows(
    `SELECT (SELECT COUNT(*) FROM live_viewer_heartbeats WHERE session_id = ? AND last_seen_at > UTC_TIMESTAMP() - INTERVAL 20 SECOND AND deleted_at IS NULL) AS recent,
       (SELECT COUNT(*) FROM live_participants WHERE session_id = ? AND deleted_at IS NULL AND left_at IS NULL AND blocked_at IS NULL) AS joined`,
    [sessionId, sessionId]);
  const watching = Math.max(Number(present.recent), Number(present.joined));
  const rounds = await rows(
    "SELECT lot_id, manual_lot_id, status, outcome FROM live_lot_rounds WHERE auction_id = ? AND deleted_at IS NULL ORDER BY id", [auctionId]);
  const latest = new Map(rounds.map((r) => [r.manual_lot_id ? `manual-${r.manual_lot_id}` : `lot-${r.lot_id}`, r]));
  const result = (key: string) => ({
    outcome: latest.get(key)?.outcome ? String(latest.get(key)!.outcome) : null,
    open: latest.get(key)?.status === "open",
  });
  const lots = await listLots(auctionId, lang);
  const manual = await rows(
    "SELECT id, lot_number, starting_price FROM live_manual_lots WHERE session_id = ? AND deleted_at IS NULL ORDER BY id", [sessionId]);

  // Each pause lasts until the next start or resume. An unfinished one is where the clock stopped.
  const marks = await rows(
    `SELECT action, created_at FROM live_events
     WHERE session_id = ? AND action IN ('session_paused','session_resumed','session_started') AND deleted_at IS NULL
     ORDER BY created_at, id`, [sessionId]);
  let pausedSeconds = 0;
  let pausedAt: Date | null = null;
  for (const m of marks) {
    if (m.action === "session_paused") pausedAt ??= m.created_at as Date;
    else if (pausedAt) {
      pausedSeconds += Math.max(0, Math.round(((m.created_at as Date).getTime() - pausedAt.getTime()) / 1000));
      pausedAt = null;
    }
  }

  return {
    pausedSeconds,
    pausedAt: iso(pausedAt),
    watching,
    lots: lots.map((lot, index) => ({
      id: lot.id, number: String(index + 1).padStart(3, "0"), name: lot.name, startingPrice: lot.startingPrice, ...result(`lot-${lot.id}`),
    })),
    manual: manual.map((m) => ({
      id: Number(m.id), number: String(m.lot_number), startingPrice: Number(m.starting_price), ...result(`manual-${m.id}`),
    })),
  };
}

export type RoomCommand =
  | { type: "sessionBlock"; userId: number; blocked: boolean }
  | { type: "leave" };

// A participant row for someone who is blocked before (or without) joining the video.
const ensureParticipant = (sessionId: number, userId: number) => run(
  `INSERT IGNORE INTO live_participants (session_id, user_id, identity, name, role, created_by)
   SELECT ?, id, CONCAT('viewer-', id), full_name, 'viewer', id FROM users WHERE id = ?`, [sessionId, userId]);

// Every command is checked against the database, never against what the browser claims.
export async function command(sessionId: number, userId: number, c: RoomCommand): Promise<boolean> {
  const a = await access(sessionId, userId);
  if (!a || a.blocked) return false;
  if (c.type === "leave") {
    await leaveParticipant(sessionId, userId);
    await markGone(sessionId, userId);
    return true;
  }
  if (a.status === "completed" || a.status === "cancelled" || !a.canModerate) return false;
  // Nobody can block the auctioneer or themselves.
  if (c.userId === a.ownerId || c.userId === userId) return false;
  await ensureParticipant(sessionId, c.userId);
  // Unblocking lets them join again. It does not reconnect them.
  if (!c.blocked) {
    await run("UPDATE live_participants SET blocked_at = NULL, updated_by = ? WHERE session_id = ? AND user_id = ?", [userId, sessionId, c.userId]);
    return true;
  }
  await run("UPDATE live_participants SET blocked_at = UTC_TIMESTAMP(), left_at = UTC_TIMESTAMP(), updated_by = ? WHERE session_id = ? AND user_id = ?",
    [userId, sessionId, c.userId]);
  await markGone(sessionId, c.userId);
  const config = livekitConfig();
  if (config) {
    const rooms = new RoomServiceClient(config.url.replace(/^ws/, "http"), config.apiKey, config.apiSecret);
    // They may not be connected right now. A new token is refused either way.
    await rooms.removeParticipant(a.room, `viewer-${c.userId}`).catch(() => {});
  }
  return true;
}
