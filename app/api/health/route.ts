import { cacheStats } from "@/lib/cache";
import { coordinationStatus } from "@/lib/coordination";
import { poolStats, getReadPool } from "@/lib/db";
import { livekitConfig } from "@/lib/livekit";
import { metricsSnapshot } from "@/lib/metrics";
import { streamingStatus } from "@/lib/streaming";
import type { RowDataPacket } from "mysql2/promise";

// Operational snapshot for monitoring and recovery. No secrets are exposed.
export async function GET() {
  let dbOk = false;
  let latencyMs = 0;
  let version = 0;
  try {
    const start = Date.now();
    const [rows] = await getReadPool().execute<RowDataPacket[]>("SELECT state_version FROM live_auction_state ORDER BY state_version DESC LIMIT 1");
    latencyMs = Date.now() - start;
    dbOk = true;
    version = Number(rows[0]?.state_version ?? 0);
  } catch {}
  return Response.json({
    ok: dbOk,
    timestamp: new Date().toISOString(),
    database: { ok: dbOk, latencyMs, latestStateVersion: version, pools: poolStats() },
    cache: cacheStats(),
    coordination: coordinationStatus(),
    streaming: streamingStatus(),
    livekit: { configured: Boolean(livekitConfig()) },
    metrics: metricsSnapshot(),
  }, { status: dbOk ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
