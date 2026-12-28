import "server-only";
import { getPool } from "./db";

type Store = typeof globalThis & { gemexMetrics?: Map<string, number> };
const g = globalThis as Store;
const counters = (g.gemexMetrics ??= new Map<string, number>());

export function metric(name: string, by = 1) {
  counters.set(name, (counters.get(name) ?? 0) + by);
}

export function metricsSnapshot() {
  return Object.fromEntries([...counters.entries()].sort(([a], [b]) => a.localeCompare(b)));
}

// Persists a low-cardinality snapshot for monitoring without adding a write to every request.
export async function flushMetrics(sessionId?: number) {
  const snapshot = metricsSnapshot();
  if (Object.keys(snapshot).length === 0) return;
  const values = Object.entries(snapshot);
  await getPool().query(
    `INSERT INTO live_metrics (session_id, metric, value, created_by) VALUES ${values.map(() => "(?, ?, ?, NULL)").join(",")}`,
    values.flatMap(([name, value]) => [sessionId ?? null, name, value]),
  ).catch(() => {});
  counters.clear();
}
