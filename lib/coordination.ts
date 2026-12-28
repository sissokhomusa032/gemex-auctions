import "server-only";
import { EventEmitter } from "node:events";
import type Redis from "ioredis";
import type { AuctionBroadcast } from "./broadcast";

type Store = typeof globalThis & {
  gemexBus?: EventEmitter;
  gemexRedis?: Redis | null;
  gemexRedisSub?: Redis | null;
};
const store = globalThis as Store;

const channel = (sessionId: number) => `gemex:auction:${sessionId}`;

function bus() {
  store.gemexBus ??= new EventEmitter().setMaxListeners(0);
  return store.gemexBus;
}

async function redis(): Promise<Redis | null> {
  if (!process.env.REDIS_URL) return null;
  if ("gemexRedis" in store) return store.gemexRedis ?? null;
  try {
    const { default: RedisClient } = await import("ioredis");
    if ("gemexRedis" in store) return store.gemexRedis ?? null;
    const client = new RedisClient(process.env.REDIS_URL, { maxRetriesPerRequest: 1 });
    client.on("error", () => {});
    store.gemexRedis = client;
    return client;
  } catch {
    store.gemexRedis = null;
    return null;
  }
}

async function subRedis(): Promise<Redis | null> {
  if (!process.env.REDIS_URL) return null;
  if ("gemexRedisSub" in store) return store.gemexRedisSub ?? null;
  try {
    const { default: RedisClient } = await import("ioredis");
    if ("gemexRedisSub" in store) return store.gemexRedisSub ?? null;
    const client = new RedisClient(process.env.REDIS_URL, { maxRetriesPerRequest: null, lazyConnect: true });
    client.on("error", () => {});
    store.gemexRedisSub = client;
    // Hand each message to every local listener of that channel.
    client.on("message", (chan, raw) => {
      try {
        bus().emit(chan, JSON.parse(raw) as AuctionBroadcast);
      } catch {}
    });
    return client;
  } catch {
    store.gemexRedisSub = null;
    return null;
  }
}

// Cross-instance distribution. Redis is optional; the database version and LiveKit data channel
// remain authoritative even without it.
export async function publishAuction(payload: AuctionBroadcast) {
  bus().emit(channel(payload.sessionId), payload);
  const client = await redis();
  if (client) await client.publish(channel(payload.sessionId), JSON.stringify(payload)).catch(() => {});
}

export async function subscribeAuction(sessionId: number, listener: (payload: AuctionBroadcast) => void): Promise<() => void> {
  const ch = channel(sessionId);
  bus().on(ch, listener);
  const sub = await subRedis();
  if (sub) await sub.subscribe(ch).catch(() => {});
  return () => {
    bus().off(ch, listener);
    // Leave the Redis channel only when no other viewer on this instance still needs it.
    if (sub && bus().listenerCount(ch) === 0) sub.unsubscribe(ch).catch(() => {});
  };
}

export const coordinationStatus = () => ({
  backend: process.env.REDIS_URL ? (store.gemexRedis ? "redis" : "redis-pending") : "process",
  localListeners: bus().eventNames().length,
});
