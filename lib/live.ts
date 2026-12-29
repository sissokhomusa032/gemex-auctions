import "server-only";
import { randomUUID } from "node:crypto";
import { AccessToken, RoomServiceClient } from "livekit-server-sdk";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { getPool } from "./db";
import { livekitConfig } from "./livekit";
import { access, joinParticipant } from "./room";
import { syncAuctionState } from "./bids";
import { bumpState } from "./announce";

export type LiveStatus = "ready" | "live" | "paused" | "completed" | "cancelled";
export type LiveAction = "start" | "pause" | "end";

const log = (sessionId: number, userId: number, action: string) => getPool().execute(
  "INSERT INTO live_events (session_id, user_id, action, created_by) VALUES (?, ?, ?, ?)", [sessionId, userId, action, userId]);

// Only the owner gets a session back.
export async function getSession(id: number, userId: number) {
  const [rows] = await getPool().execute<RowDataPacket[]>(
    `SELECT s.id, s.status, s.room_name, a.title, a.location FROM live_sessions s JOIN auctions a ON a.id = s.auction_id
     WHERE s.id = ? AND a.created_by = ? AND s.deleted_at IS NULL AND a.deleted_at IS NULL`, [id, userId]);
  return rows[0] ? { id: Number(rows[0].id), status: rows[0].status as LiveStatus, room: String(rows[0].room_name), title: String(rows[0].title), location: String(rows[0].location) } : null;
}

// The broadcast this auctioneer has on air right now, if any.
export async function activeSessionId(userId: number) {
  const [rows] = await getPool().execute<RowDataPacket[]>(
    `SELECT s.id FROM live_sessions s JOIN auctions a ON a.id = s.auction_id
     WHERE a.created_by = ? AND s.status = 'live' AND s.deleted_at IS NULL AND a.deleted_at IS NULL ORDER BY s.id DESC LIMIT 1`, [userId]);
  return rows[0] ? Number(rows[0].id) : null;
}

// The broadcast that viewers of a published auction can join right now.
export async function liveSession(auctionId: number) {
  const [rows] = await getPool().execute<RowDataPacket[]>(
    `SELECT s.id, s.room_name FROM live_sessions s JOIN auctions a ON a.id = s.auction_id
     WHERE a.id = ? AND s.status = 'live' AND s.deleted_at IS NULL AND a.published_at IS NOT NULL AND a.deleted_at IS NULL
     ORDER BY s.id DESC LIMIT 1`, [auctionId]);
  return rows[0] ? { id: Number(rows[0].id), room: String(rows[0].room_name) } : null;
}

// Watch only. The identity differs from the auctioneer's, so joining never disconnects the broadcast.
export async function viewerToken(auctionId: number, user: { id: number; name: string }) {
  const session = await liveSession(auctionId);
  if (!session) return { error: "closed" as const };
  const allowed = await access(session.id, user.id);
  if (!allowed || allowed.blocked) return { error: "blocked" as const };
  const config = livekitConfig();
  if (!config) return { error: "failed" as const };
  await joinParticipant(session.id, user.id);
  const token = new AccessToken(config.apiKey, config.apiSecret, { identity: `viewer-${user.id}`, name: user.name, ttl: "2h" });
  token.addGrant({ roomJoin: true, room: session.room, canPublish: false, canSubscribe: true, canPublishData: false });
  return { url: config.url, token: await token.toJwt() };
}

// Resumes the active session, or creates one. The unique key stops duplicates.
export async function openSession(auctionId: number, userId: number): Promise<number | null> {
  const pool = getPool();
  const [allowed] = await pool.execute<RowDataPacket[]>(
    `SELECT id FROM auctions WHERE id = ? AND created_by = ? AND published_at IS NOT NULL AND deleted_at IS NULL
     AND NOT EXISTS (SELECT 1 FROM live_sessions s WHERE s.auction_id = auctions.id AND s.status = 'completed' AND s.deleted_at IS NULL)`,
    [auctionId, userId]);
  if (!allowed.length) return null;
  try {
    const [made] = await pool.execute<ResultSetHeader>(
      "INSERT INTO live_sessions (auction_id, room_name, status, created_by) VALUES (?, ?, 'ready', ?)",
      [auctionId, `gemex-${auctionId}-${randomUUID()}`, userId]);
    await log(made.insertId, userId, "session_created");
    await syncAuctionState(made.insertId);
    return made.insertId;
  } catch (error) {
    if ((error as { code?: string }).code !== "ER_DUP_ENTRY") throw error;
    const [rows] = await pool.execute<RowDataPacket[]>("SELECT id FROM live_sessions WHERE active_auction_id = ?", [auctionId]);
    return rows[0] ? Number(rows[0].id) : null;
  }
}

export async function changeSession(id: number, action: LiveAction, user: { id: number; name: string }) {
  const session = await getSession(id, user.id);
  if (!session || session.status === "completed" || session.status === "cancelled") return { error: "closed" as const };
  const config = livekitConfig();
  if (!config) return { error: "config" as const };
  const rooms = new RoomServiceClient(config.url.replace(/^ws/, "http"), config.apiKey, config.apiSecret);
  const pool = getPool();

  if (action === "start") {
    const room = await rooms.createRoom({ name: session.room, emptyTimeout: 600, departureTimeout: 600 });
    await pool.execute(
      `UPDATE live_sessions SET status = 'live', room_sid = ?, started_by = COALESCE(started_by, ?),
       started_at = COALESCE(started_at, UTC_TIMESTAMP()), updated_by = ? WHERE id = ? AND status IN ('ready','paused','live')`,
      [room.sid, user.id, user.id, id]);
    await log(id, user.id, session.status === "paused" ? "session_resumed" : session.status === "live" ? "broadcaster_reconnected" : "session_started");
    await bumpState(id, user.id);
    const token = new AccessToken(config.apiKey, config.apiSecret, { identity: `user-${user.id}`, name: user.name, ttl: "2h" });
    token.addGrant({ roomJoin: true, room: session.room, canPublish: true, canSubscribe: true, canPublishData: false, roomAdmin: true });
    return { status: "live" as const, url: config.url, token: await token.toJwt() };
  }
  if (action === "pause") {
    const [paused] = await pool.execute<ResultSetHeader>("UPDATE live_sessions SET status = 'paused', updated_by = ? WHERE id = ? AND status = 'live'", [user.id, id]);
    // A second pause click is not a second pause.
    if (paused.affectedRows) {
      await log(id, user.id, "session_paused");
      await bumpState(id, user.id);
    }
    return { status: "paused" as const };
  }
  // A session that never started is cancelled. Ending never picks a winner.
  const status = session.status === "ready" ? ("cancelled" as const) : ("completed" as const);
  await pool.execute("UPDATE live_sessions SET status = ?, ended_at = UTC_TIMESTAMP(), updated_by = ? WHERE id = ?", [status, user.id, id]);
  // Ending closes any open round, so the history records that closing too.
  await pool.execute(
    `INSERT INTO live_events (session_id, lot_id, user_id, action, details, created_by)
     SELECT session_id, lot_id, ?, 'bidding_close',
       JSON_OBJECT('source', IF(manual_lot_id IS NULL, 'lot', 'manual'), 'item', COALESCE(manual_lot_id, lot_id), 'round', id), ?
     FROM live_lot_rounds WHERE session_id = ? AND status = 'open'`, [user.id, user.id, id]);
  await pool.execute(
    "UPDATE live_lot_rounds SET status = 'closed', closed_at = UTC_TIMESTAMP(), updated_by = ? WHERE session_id = ? AND status = 'open'", [user.id, id]);
  await log(id, user.id, "session_ended");
  await bumpState(id, user.id);
  // The room may already be gone.
  await rooms.deleteRoom(session.room).catch(() => {});
  return { status };
}
