import { shared } from "@/lib/cache";
import { getReadPool } from "@/lib/db";
import { liveSession } from "@/lib/live";
import { deliveryMode, hlsUrlFor, streamingConfig } from "@/lib/streaming";
import type { RowDataPacket } from "mysql2/promise";

// Chooses how a viewer receives live video. Large audiences use CDN-backed HLS so LiveKit
// concurrent-connection limits are not exhausted by spectators, while bidding stays interactive.
export async function GET(_request: Request, { params }: RouteContext<"/api/live/[auctionId]/stream">) {
  const { auctionId } = await params;
  if (!/^\d+$/.test(auctionId)) return new Response(null, { status: 404 });
  const id = Number(auctionId);
  const session = await liveSession(id);
  if (!session) return Response.json({ error: "closed" }, { status: 404 });

  const config = streamingConfig();
  const hls = hlsUrlFor(id, session.room, config);
  const watching = await shared(`watching:${session.id}`, async () => {
    const [rows] = await getReadPool().execute<RowDataPacket[]>(
      "SELECT COUNT(*) AS n FROM live_viewer_heartbeats WHERE session_id = ? AND last_seen_at > UTC_TIMESTAMP() - INTERVAL 20 SECOND AND deleted_at IS NULL",
      [session.id]);
    return Number(rows[0]?.n ?? 0);
  }, 3000);
  const mode = deliveryMode(watching, Boolean(hls), config);
  return Response.json(
    { sessionId: session.id, deliveryMode: mode, hlsUrl: mode === "hls" ? hls : null, watching, threshold: config.threshold },
    { headers: { "Cache-Control": `private, max-age=${config.manifestCacheSeconds}` } },
  );
}
