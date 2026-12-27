import "server-only";
import mysql from "mysql2/promise";

const store = globalThis as typeof globalThis & { gemexPool?: mysql.Pool };

export function getPool(): mysql.Pool {
  store.gemexPool ??= mysql.createPool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT ?? 3306),
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    charset: "utf8mb4",
    timezone: "Z",
    connectionLimit: 10,
  });
  // Store all times in UTC.
  store.gemexPool.pool.on("connection", (connection) => {
    connection.query("SET time_zone = '+00:00'");
  });
  return store.gemexPool;
}
