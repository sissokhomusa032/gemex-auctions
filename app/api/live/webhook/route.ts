import { WebhookReceiver } from "livekit-server-sdk";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { getPool } from "@/lib/db";
import { livekitConfig } from "@/lib/livekit";

// LiveKit calls this when someone connects or disconnects, including closed tabs and lost networks.
export async function POST(request: Request) {
  const config = livekitConfig();
  if (!config) return new Response(null, { status: 503 });

  let event;
  try {
    // Checks the signature, so nobody else can add attendance.
    event = await new WebhookReceiver(config.apiKey, config.apiSecret)
      .receive(await request.text(), request.headers.get("authorization") ?? "");
  } catch {
    return new Response(null, { status: 401 });
  }

  const person = event.participant;
  const joined = event.event === "participant_joined";
  const left = event.event === "participant_left" || event.event === "participant_connection_aborted";
  const match = /^(viewer|user)-(\d+)$/.exec(person?.identity ?? "");
  if ((!joined && !left) || !person || !match || !event.room) return Response.json({ ok: true });

  const viewer = match[1] === "viewer";
  const userId = Number(match[2]);
  const at = Number(event.createdAt);
  const joinedAt = Number(person.joinedAt) || at;

  const db = await getPool().getConnection();
  try {
    await db.beginTransaction();
    // LiveKit may send the same event again. It is counted once.
    const [first] = await db.execute<ResultSetHeader>(
      "INSERT IGNORE INTO live_webhooks (event_id, event) VALUES (?, ?)", [event.id, event.event.slice(0, 40)]);
    const [sessions] = await db.execute<RowDataPacket[]>("SELECT id FROM live_sessions WHERE room_name = ?", [event.room.name]);
    if (first.affectedRows && sessions[0]) {
      const sessionId = Number(sessions[0].id);
      // Works in any order: a late "joined" never clears a leave time.
      await db.execute(
        `INSERT INTO live_visits (session_id, user_id, participant_sid, role, joined_at, left_at, created_by)
         VALUES (?, ?, ?, ?, FROM_UNIXTIME(?), FROM_UNIXTIME(?), ?)
         ON DUPLICATE KEY UPDATE left_at = COALESCE(left_at, VALUES(left_at))`,
        [sessionId, userId, person.sid, viewer ? "viewer" : "broadcaster", joinedAt, left ? at : null, userId]);
      await db.execute(
        "INSERT INTO live_events (session_id, user_id, action, created_at, created_by) VALUES (?, ?, ?, FROM_UNIXTIME(?), ?)",
        [sessionId, userId, `${viewer ? "viewer" : "broadcaster"}_${joined ? "connected" : "disconnected"}`, at, userId]);
    }
    await db.commit();
    return Response.json({ ok: true });
  } catch (error) {
    await db.rollback();
    console.error("Webhook failed:", (error as { code?: string }).code);
    // An error status makes LiveKit send the event again.
    return new Response(null, { status: 500 });
  } finally {
    db.release();
  }
}
