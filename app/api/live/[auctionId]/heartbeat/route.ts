import { getPool } from "@/lib/db";
import { checkRateLimit, rateLimitHeaders } from "@/lib/rate-limit";
import { access } from "@/lib/room";
import { getUser } from "@/lib/session";

// Batched attendance: one cheap upsert per viewer every ~10 seconds, instead of a DB write
// from every state poll. Accurate presence is used for delivery-mode decisions and dashboards.
export async function POST(request: Request, { params }: RouteContext<"/api/live/[auctionId]/heartbeat">) {
  const { auctionId } = await params;
  const user = await getUser();
  if (!user) return new Response(null, { status: 401 });
  if (!/^\d+$/.test(auctionId)) return new Response(null, { status: 404 });
  if (!(await checkRateLimit("heartbeat", String(user.id), 20, 10000))) {
    return new Response(null, { status: 429, headers: rateLimitHeaders(20, 10000) });
  }
  const body = await request.json().catch(() => ({}));
  const sessionId = Number(body.sessionId);
  const mode = body.deliveryMode === "hls" ? "hls" : "livekit";
  if (!Number.isSafeInteger(sessionId) || sessionId <= 0) return new Response(null, { status: 400 });
  const allowed = await access(sessionId, user.id);
  if (!allowed || allowed.auctionId !== Number(auctionId) || allowed.blocked) return new Response(null, { status: 404 });
  await getPool().execute(
    `INSERT INTO live_viewer_heartbeats (session_id, user_id, last_seen_at, delivery_mode, created_by)
     VALUES (?, ?, UTC_TIMESTAMP(), ?, ?)
     ON DUPLICATE KEY UPDATE last_seen_at = UTC_TIMESTAMP(), delivery_mode = VALUES(delivery_mode), updated_by = VALUES(created_by)`,
    [sessionId, user.id, mode, user.id],
  );
  return Response.json({ ok: true });
}
