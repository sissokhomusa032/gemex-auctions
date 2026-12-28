import fs from "node:fs";
import path from "node:path";
import mysql from "mysql2/promise";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
const env = Object.fromEntries(
  fs.readFileSync(path.join(root, ".env.local"), "utf8")
    .split(/\r?\n/)
    .filter((l) => l && !l.trim().startsWith("#") && l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, "")];
    })
);

const connection = await mysql.createConnection({
  host: env.DB_HOST,
  port: Number(env.DB_PORT ?? 3306),
  database: env.DB_NAME,
  user: env.DB_USER,
  password: env.DB_PASSWORD,
  ssl: env.DB_SSL === "true" ? { minVersion: "TLSv1.2" } : undefined,
  timezone: "Z",
  connectTimeout: 10000,
});

try {
  const [version] = await connection.query("SELECT VERSION() AS version, @@max_connections AS max_connections, @@time_zone AS tz");
  console.log("SERVER:", version[0]);
  const [tables] = await connection.query("SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? ORDER BY TABLE_NAME", [env.DB_NAME]);
  console.log("TABLES:", tables.map((t) => t.TABLE_NAME).join(", "));
  const [migrations] = await connection.query("SELECT id FROM schema_migrations ORDER BY id").catch(() => [[]]);
  console.log("MIGRATIONS:", migrations.map((m) => m.id).join(", "));
  for (const name of ["live_bids", "live_lot_rounds", "live_sessions", "live_participants", "live_events", "live_visits", "live_manual_lots", "live_lot_results"]) {
    if (!tables.some((t) => t.TABLE_NAME === name)) continue;
    const [cols] = await connection.query("SHOW COLUMNS FROM ??", [name]);
    const [idx] = await connection.query("SHOW INDEX FROM ??", [name]);
    console.log(`\n${name} columns:`, cols.map((c) => `${c.Field}:${c.Type}`).join(", "));
    console.log(`${name} indexes:`, [...new Set(idx.map((i) => `${i.Key_name}(${i.Column_name})`))].join(", "));
  }
} finally {
  await connection.end();
}
