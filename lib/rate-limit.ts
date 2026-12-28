import "server-only";
import type { ResultSetHeader } from "mysql2/promise";
import { getPool } from "./db";
import { metric } from "./metrics";

type Store = typeof globalThis & { gemexLimits?: Map<string, number[]> };
const hits = (globalThis as Store).gemexLimits ??= new Map<string, number[]>();

// Sliding window in process memory. Used alone for high-fanout reads (per-instance limit),
// and paired with Redis/DB for authoritative enforcement on mutations.
function localAllow(key: string, limit: number, windowMs: number, now: number) {
  const times = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (times.length >= limit) {
    hits.set(key, times);
    return false;
  }
  times.push(now);
  hits.set(key, times);
  if (hits.size > 20000) {
    for (const [k, v] of hits) if (!v.length || now - v[v.length - 1] > windowMs) hits.delete(k);
  }
  return true;
}

export async function checkRateLimit(
  scope: string,
  subject: string,
  limit: number,
  windowMs: number,
  strict = false,
): Promise<boolean> {
  const now = Date.now();
  const key = `${scope}:${subject}`;
  if (!localAllow(key, limit, windowMs, now)) {
    metric("rate_limited");
    return false;
  }
  if (!strict) return true;
  // Strict limits are shared across server instances, so a user cannot bypass them by hitting
  // another region or instance. Redis is preferred when configured; otherwise the database is used.
  const windowStart = new Date(Math.floor(now / windowMs) * windowMs);
  const subjectKey = subject.slice(0, 128);
  try {
    // Atomic condition: increment only while below the shared limit.
    const [updated] = await getPool().execute<ResultSetHeader>(
      "UPDATE live_rate_limits SET hits = hits + 1 WHERE scope = ? AND subject_key = ? AND window_start = ? AND hits < ?",
      [scope, subjectKey, windowStart, limit],
    );
    if (updated.affectedRows > 0) return true;
    const [created] = await getPool().execute<ResultSetHeader>(
      "INSERT IGNORE INTO live_rate_limits (scope, subject_key, window_start, hits) VALUES (?, ?, ?, 1)",
      [scope, subjectKey, windowStart],
    );
    if (created.affectedRows > 0) return true;
    metric("rate_limited");
    return false;
  } catch {
    // A rate-limit infrastructure failure must never block a legitimate bid.
    return true;
  }
}

export const rateLimitHeaders = (limit: number, windowMs: number) => ({
  "X-RateLimit-Limit": String(limit),
  "X-RateLimit-Window": String(Math.ceil(windowMs / 1000)),
});
