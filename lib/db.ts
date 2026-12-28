import "server-only";
import mysql from "mysql2/promise";

type PoolCounters = { acquired: number; released: number; errors: number; startedAt: number };
type Store = typeof globalThis & {
  gemexPool?: mysql.Pool;
  gemexReadPool?: mysql.Pool;
  gemexWriteCounters?: PoolCounters;
  gemexReadCounters?: PoolCounters;
};
const store = globalThis as Store;

function counters(): PoolCounters {
  return { acquired: 0, released: 0, errors: 0, startedAt: Date.now() };
}

function createPool(read: boolean): mysql.Pool {
  const ssl = process.env.DB_SSL === "true" ? { minVersion: "TLSv1.2" } : undefined;
  const host = (read ? process.env.DB_READ_HOST : undefined) || process.env.DB_HOST;
  const user = (read ? process.env.DB_READ_USER : undefined) || process.env.DB_USER;
  const password = (read ? process.env.DB_READ_PASSWORD : undefined) || process.env.DB_PASSWORD;
  // Keep (instances x (write + read) x connectionLimit) below the database's max_connections.
  const limit = Number(read ? process.env.DB_READ_POOL_SIZE || process.env.DB_POOL_SIZE : process.env.DB_POOL_SIZE) || 12;
  const pool = mysql.createPool({
    host,
    port: Number(process.env.DB_PORT ?? 3306),
    database: process.env.DB_NAME,
    user,
    password,
    ssl,
    charset: "utf8mb4",
    timezone: "Z",
    waitForConnections: true,
    connectionLimit: limit,
    queueLimit: Number(process.env.DB_QUEUE_LIMIT ?? 500),
    connectTimeout: Number(process.env.DB_CONNECT_TIMEOUT ?? 8000),
    idleTimeout: Number(process.env.DB_IDLE_TIMEOUT ?? 30000),
    enableKeepAlive: true,
    keepAliveInitialDelay: 10000,
  });
  const stats = read ? (store.gemexReadCounters ??= counters()) : (store.gemexWriteCounters ??= counters());
  // Store all times in UTC on every pooled connection.
  pool.on("connection", (connection) => {
    connection.query("SET time_zone = '+00:00'");
  });
  pool.on("acquire", () => { stats.acquired++; });
  pool.on("release", () => { stats.released++; });
  return pool;
}

export function getPool(): mysql.Pool {
  store.gemexPool ??= createPool(false);
  return store.gemexPool;
}

// Read-only pool for state polling and high-fanout queries. Bid correctness always uses getPool().
export function getReadPool(): mysql.Pool {
  store.gemexReadPool ??= createPool(true);
  return store.gemexReadPool;
}

type CorePool = {
  config: { connectionLimit: number };
  _allConnections?: unknown[];
  _freeConnections?: unknown[];
  _connectionQueue?: unknown[];
};

function describe(pool: mysql.Pool | undefined, stats: PoolCounters | undefined) {
  if (!pool) return null;
  const core = pool.pool as unknown as CorePool;
  const total = core._allConnections?.length ?? 0;
  const idle = core._freeConnections?.length ?? 0;
  return {
    limit: core.config.connectionLimit,
    total,
    idle,
    active: Math.max(0, (stats?.acquired ?? 0) - (stats?.released ?? 0)),
    waiting: core._connectionQueue?.length ?? 0,
    acquired: stats?.acquired ?? 0,
    released: stats?.released ?? 0,
    errors: stats?.errors ?? 0,
    uptimeSeconds: stats ? Math.floor((Date.now() - stats.startedAt) / 1000) : 0,
  };
}

export function poolStats() {
  return {
    write: describe(store.gemexPool, store.gemexWriteCounters),
    read: describe(store.gemexReadPool, store.gemexReadCounters),
  };
}
