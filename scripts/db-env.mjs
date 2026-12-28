// Loads .env.local / .env for standalone verification scripts (never commits secrets).
import fs from "node:fs";
import path from "node:path";
import mysql from "mysql2/promise";

export const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
export const env = {};
for (const file of [".env.local", ".env"]) {
  const file_path = path.join(root, file);
  if (!fs.existsSync(file_path)) continue;
  for (const line of fs.readFileSync(file_path, "utf8").split(/\r?\n/)) {
    if (!line || line.trim().startsWith("#") || !line.includes("=")) continue;
    const i = line.indexOf("=");
    const key = line.slice(0, i).trim();
    if (!(key in env)) env[key] = line.slice(i + 1).trim().replace(/^["']|["']$/g, "");
  }
}

export async function connect() {
  const connection = await mysql.createConnection({
    host: env.DB_HOST,
    port: Number(env.DB_PORT ?? 3306),
    database: env.DB_NAME,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    ssl: env.DB_SSL === "true" ? { minVersion: "TLSv1.2" } : undefined,
    charset: "utf8mb4",
    timezone: "Z",
    multipleStatements: false,
    connectTimeout: 15000,
  });
  await connection.query("SET time_zone = '+00:00'");
  return connection;
}
