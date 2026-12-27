import "server-only";
import { RoomServiceClient } from "livekit-server-sdk";
import type { RowDataPacket } from "mysql2/promise";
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

// What this user may do in this session.
export async function access(sessionId: number, userId: number) {
  const [r] = await rows(
    `SELECT s.auction_id, s.status, s.room_name, s.comments_enabled, s.pinned_message, s.started_at, a.created_by, a.published_at,
       (SELECT COUNT(*) FROM live_moderators m WHERE m.auction_id = a.id AND m.user_id = ? AND m.deleted_at IS NULL) AS moderator,
       p.chat_blocked_at, p.blocked_at
     FROM live_sessions s JOIN auctions a ON a.id = s.auction_id
     LEFT JOIN live_participants p ON p.session_id = s.id AND p.user_id = ? AND p.deleted_at IS NULL
     WHERE s.id = ? AND s.deleted_at IS NULL AND a.deleted_at IS NULL`, [userId, userId, sessionId]);
  if (!r) return null;
  const isOwner = Number(r.created_by) === userId;
  if (!isOwner && !r.published_at) return null;
  return {
    auctionId: Number(r.auction_id), ownerId: Number(r.created_by), status: String(r.status), room: String(r.room_name),
    commentsEnabled: Boolean(r.comments_enabled), pinned: r.pinned_message ? String(r.pinned_message) : null,
    startedAt: iso(r.started_at), isOwner, canModerate: isOwner || Number(r.moderator) > 0,
    chatBlocked: Boolean(r.chat_blocked_at), blocked: !isOwner && Boolean(r.blocked_at),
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
}

export async function leaveParticipant(sessionId: number, userId: number) {
  await run("UPDATE live_participants SET left_at = UTC_TIMESTAMP(), updated_by = ? WHERE session_id = ? AND user_id = ?",
    [userId, sessionId, userId]);
}

export async function roomState(sessionId: number, a: Access, userId: number, lang: string) {
  const comments = await rows(
    `SELECT c.id, c.user_id, c.message, c.created_at, u.full_name, p.chat_blocked_at,
       (SELECT COUNT(*) FROM live_chat_likes l WHERE l.chat_id = c.id AND l.deleted_at IS NULL) AS likes,
       (SELECT COUNT(*) FROM live_chat_likes l WHERE l.chat_id = c.id AND l.user_id = ? AND l.deleted_at IS NULL) AS liked,
       (SELECT COUNT(*) FROM live_moderators m WHERE m.auction_id = ? AND m.user_id = c.user_id AND m.deleted_at IS NULL) AS moderator
     FROM live_chat c JOIN users u ON u.id = c.user_id
     LEFT JOIN live_participants p ON p.session_id = c.session_id AND p.user_id = c.user_id
     WHERE c.session_id = ? AND c.deleted_at IS NULL ORDER BY c.id DESC LIMIT 50`, [userId, a.auctionId, sessionId]);
  const participants = await rows(
    `SELECT user_id, name, role, joined_at, left_at, chat_blocked_at, blocked_at FROM live_participants
     WHERE session_id = ? AND deleted_at IS NULL ORDER BY left_at IS NOT NULL, name LIMIT 500`, [sessionId]);
  const rounds = await rows(
    `SELECT lot_id, status, outcome FROM live_lot_rounds WHERE auction_id = ? AND deleted_at IS NULL ORDER BY id`, [a.auctionId]);
  const latest = new Map(rounds.map((r) => [Number(r.lot_id), r]));
  const lots = await listLots(a.auctionId, lang);

  return {
    startedAt: a.startedAt, commentsEnabled: a.commentsEnabled, pinned: a.pinned, isOwner: a.isOwner,
    canModerate: a.canModerate, chatBlocked: a.chatBlocked,
    comments: comments.reverse().map((c) => ({
      id: Number(c.id), userId: Number(c.user_id), name: String(c.full_name), message: String(c.message),
      at: iso(c.created_at)!, likes: Number(c.likes), liked: Number(c.liked) > 0,
      host: Number(c.user_id) === a.ownerId, moderator: Number(c.moderator) > 0, chatBlocked: Boolean(c.chat_blocked_at),
    })),
    watching: participants.filter((p) => !p.left_at && !p.blocked_at).length,
    participants: a.canModerate ? participants.map((p) => ({
      userId: Number(p.user_id), name: String(p.name), role: String(p.role), joinedAt: iso(p.joined_at),
      online: !p.left_at, chatBlocked: Boolean(p.chat_blocked_at), blocked: Boolean(p.blocked_at),
    })) : [],
    lots: lots.map((lot, index) => ({
      id: lot.id, number: index + 1, name: lot.name, category: lot.category, startingPrice: lot.startingPrice,
      outcome: latest.get(lot.id)?.outcome ? String(latest.get(lot.id)!.outcome) : null,
      open: latest.get(lot.id)?.status === "open",
    })),
  };
}
export type RoomData = Awaited<ReturnType<typeof roomState>>;

export type RoomCommand =
  | { type: "comment"; message: string }
  | { type: "like" | "remove"; commentId: number }
  | { type: "chatBlock"; userId: number; blocked: boolean }
  | { type: "sessionBlock"; userId: number; blocked: boolean }
  | { type: "comments"; enabled: boolean }
  | { type: "pin"; message: string }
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
    return true;
  }
  if (a.status === "completed" || a.status === "cancelled") return false;

  if (c.type === "comment") {
    const message = String(c.message).trim();
    if (!message || message.length > 500 || a.chatBlocked || (!a.commentsEnabled && !a.canModerate)) return false;
    const recent = await rows(
      "SELECT id FROM live_chat WHERE session_id = ? AND user_id = ? AND created_at > CURRENT_TIMESTAMP - INTERVAL 2 SECOND", [sessionId, userId]);
    if (recent.length) return false;
    await run("INSERT INTO live_chat (session_id, user_id, message, created_by) VALUES (?, ?, ?, ?)", [sessionId, userId, message, userId]);
    return true;
  }
  if (c.type === "like") {
    const found = await rows("SELECT id FROM live_chat WHERE id = ? AND session_id = ? AND deleted_at IS NULL", [c.commentId, sessionId]);
    if (!found.length) return false;
    await run(
      `INSERT INTO live_chat_likes (chat_id, user_id, created_by) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE deleted_at = IF(deleted_at IS NULL, UTC_TIMESTAMP(), NULL), updated_by = VALUES(created_by)`,
      [c.commentId, userId, userId]);
    return true;
  }
  if (c.type === "comments" || c.type === "pin") {
    if (!a.isOwner) return false;
    if (c.type === "comments") {
      await run("UPDATE live_sessions SET comments_enabled = ?, updated_by = ? WHERE id = ?", [c.enabled ? 1 : 0, userId, sessionId]);
    } else {
      const message = String(c.message).trim().slice(0, 500) || null;
      await run("UPDATE live_sessions SET pinned_message = ?, pinned_at = IF(? IS NULL, NULL, UTC_TIMESTAMP()), updated_by = ? WHERE id = ?",
        [message, message, userId, sessionId]);
    }
    return true;
  }
  if (!a.canModerate) return false;
  if (c.type === "remove") {
    await run("UPDATE live_chat SET deleted_at = UTC_TIMESTAMP(), deleted_by = ? WHERE id = ? AND session_id = ? AND deleted_at IS NULL",
      [userId, c.commentId, sessionId]);
    return true;
  }
  // Only the two blocking commands are left, and both name a user.
  if (!("userId" in c)) return false;
  // Nobody can block the auctioneer or themselves.
  if (c.userId === a.ownerId || c.userId === userId) return false;
  await ensureParticipant(sessionId, c.userId);
  if (c.type === "chatBlock") {
    await run("UPDATE live_participants SET chat_blocked_at = IF(? = 1, UTC_TIMESTAMP(), NULL), updated_by = ? WHERE session_id = ? AND user_id = ?",
      [c.blocked ? 1 : 0, userId, sessionId, c.userId]);
    return true;
  }
  // Unblocking lets them join again. It does not reconnect them.
  if (!c.blocked) {
    await run("UPDATE live_participants SET blocked_at = NULL, updated_by = ? WHERE session_id = ? AND user_id = ?", [userId, sessionId, c.userId]);
    return true;
  }
  await run("UPDATE live_participants SET blocked_at = UTC_TIMESTAMP(), left_at = UTC_TIMESTAMP(), updated_by = ? WHERE session_id = ? AND user_id = ?",
    [userId, sessionId, c.userId]);
  const config = livekitConfig();
  if (config) {
    const rooms = new RoomServiceClient(config.url.replace(/^ws/, "http"), config.apiKey, config.apiSecret);
    // They may not be connected right now. A new token is refused either way.
    await rooms.removeParticipant(a.room, `viewer-${c.userId}`).catch(() => {});
  }
  return true;
}
