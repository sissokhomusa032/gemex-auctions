import "server-only";

// Figures that are the same for every viewer are read once and shared for a moment, so database
// load follows the number of server instances rather than the number of viewers. Never use it for
// permissions or for checking a bid. Keys include the state version when authoritative freshness matters.
export const SHARED_MS = 500;
const MAX_ENTRIES = 4000;
const cache = new Map<string, { at: number; value: Promise<unknown> }>();

export function shared<T>(key: string, load: () => Promise<T>, ttlMs = SHARED_MS): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value as Promise<T>;
  // Evict a few oldest keys instead of clearing the whole map (which causes a database stampede).
  if (cache.size >= MAX_ENTRIES) {
    let removed = 0;
    for (const oldest of cache.keys()) {
      cache.delete(oldest);
      if (++removed >= 256) break;
    }
  }
  // Callers that arrive while this is loading wait for the same promise.
  const value = load();
  cache.set(key, { at: Date.now(), value });
  value.catch(() => cache.delete(key));
  return value;
}

export function invalidate(key: string) {
  cache.delete(key);
}

export function invalidatePrefix(prefix: string) {
  for (const key of cache.keys()) if (key.startsWith(prefix)) cache.delete(key);
}

export function cacheStats() {
  return { entries: cache.size, sharedMs: SHARED_MS, maxEntries: MAX_ENTRIES };
}
