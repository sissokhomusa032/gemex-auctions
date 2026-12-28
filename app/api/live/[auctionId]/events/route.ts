import { broadcastFromState, readAuctionState, syncAuctionState } from "@/lib/bids";
import { subscribeAuction } from "@/lib/coordination";
import { shared } from "@/lib/cache";
import { getReadPool } from "@/lib/db";
import { metric } from "@/lib/metrics";
import { checkRateLimit } from "@/lib/rate-limit";
import { access } from "@/lib/room";
import { getUser } from "@/lib/session";
import { getStage } from "@/lib/stage";
import type { AuctionBroadcast } from "@/lib/broadcast";
import type { RowDataPacket } from "mysql2/promise";

// Authoritative real-time auction channel for viewers who cannot or do not join the LiveKit room
// (large CDN audiences, reconnecting clients, data-packet loss). Always sends the latest state
// from the database on connect, so reconnecting viewers immediately catch up.
export async function GET(request: Request, { params }: RouteContext<"/api/live/[auctionId]/events">) {
  const { auctionId } = await params;
  const user = await getUser();
  if (!user) return new Response(null, { status: 401 });
  if (!/^\d+$/.test(auctionId)) return new Response(null, { status: 404 });
  if (!(await checkRateLimit("events", String(user.id), 10, 60000))) return new Response(null, { status: 429 });
  const stage = await getStage(Number(auctionId), user.id);
  if (!stage) return new Response(null, { status: 404 });
  const allowed = await access(stage.sessionId, user.id);
  if (!allowed || allowed.blocked) return new Response(null, { status: 403 });

  const encoder = new TextEncoder();
  const sessionId = stage.sessionId;
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      let lastVersion = -1;
      const send = (payload: AuctionBroadcast) => {
        if (closed || payload.sessionId !== sessionId) return;
        if (payload.version <= lastVersion) return;
        lastVersion = payload.version;
        try {
          controller.enqueue(encoder.encode(`id: ${payload.version}\nevent: auction\ndata: ${JSON.stringify(payload)}\n\n`));
        } catch {
          closed = true;
        }
      };
      try {
        // Catch up from the authoritative database row immediately on connect/reconnect.
        let state = await readAuctionState(getReadPool(), sessionId);
        if (!state) state = await syncAuctionState(sessionId);
        if (state) send(broadcastFromState(state));
        const unsubscribe = await subscribeAuction(sessionId, send);
        // Database version polling guarantees delivery across instances even without Redis.
        // All viewers on this instance share one read per session, so load does not grow per viewer.
        const poll = setInterval(async () => {
          if (closed) return;
          try {
            const version = await shared(`sse-version:${sessionId}`, async () => {
              const [rows] = await getReadPool().execute<RowDataPacket[]>(
                "SELECT state_version FROM live_auction_state WHERE session_id = ? AND deleted_at IS NULL", [sessionId]);
              return Number(rows[0]?.state_version ?? 0);
            }, 900);
            if (version > lastVersion) {
              const fresh = await shared(`sse-state:${sessionId}:v${version}`, () => readAuctionState(getReadPool(), sessionId), 900);
              if (fresh) send(broadcastFromState(fresh));
            }
          } catch {}
        }, 1000);
        const keepalive = setInterval(() => {
          if (closed) return;
          try { controller.enqueue(encoder.encode(": keepalive\n\n")); } catch { closed = true; }
        }, 15000);
        const cleanup = () => {
          if (closed) return;
          closed = true;
          clearInterval(poll);
          clearInterval(keepalive);
          unsubscribe();
          try { controller.close(); } catch {}
        };
        request.signal.addEventListener("abort", cleanup, { once: true });
        // The viewer may have left while the first read was still running.
        if (request.signal.aborted) cleanup();
      } catch {
        closed = true;
        try { controller.close(); } catch {}
      }
      metric("sse_connections");
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
