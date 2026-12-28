// Runs pending numbered SQL migrations in migrations/ against the configured database.
// Tracks applied ids in schema_migrations (shared with lib/migrations.ts).
import fs from "node:fs";
import path from "node:path";
import mysql from "mysql2/promise";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
const envFiles = [".env.local", ".env"];
const env = {};
for (const file of envFiles) {
  const file_path = path.join(root, file);
  if (!fs.existsSync(file_path)) continue;
  for (const line of fs.readFileSync(file_path, "utf8").split(/\r?\n/)) {
    if (!line || line.trim().startsWith("#") || !line.includes("=")) continue;
    const i = line.indexOf("=");
    const key = line.slice(0, i).trim();
    if (!(key in env)) env[key] = line.slice(i + 1).trim().replace(/^["']|["']$/g, "");
  }
}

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

try {
  await connection.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    id VARCHAR(190) NOT NULL PRIMARY KEY,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_by BIGINT UNSIGNED NULL,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    updated_by BIGINT UNSIGNED NULL,
    deleted_at DATETIME NULL,
    deleted_by BIGINT UNSIGNED NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

  const [rows] = await connection.query("SELECT id FROM schema_migrations");
  const done = new Set(rows.map((r) => String(r.id)));
  const files = fs.readdirSync(path.join(root, "migrations")).filter((f) => /^\d+_.*\.sql$/.test(f)).sort();

  let applied = 0;
  for (const file of files) {
    const id = file.replace(/\.sql$/, "");
    if (done.has(id)) continue;
    const sql = fs.readFileSync(path.join(root, "migrations", file), "utf8");
    const cleaned = sql.split(/\r?\n/).filter((line) => !line.trim().startsWith("--")).join("\n");
    const statements = cleaned.split(";").map((s) => s.trim()).filter(Boolean);
    console.log(`Applying ${id} (${statements.length} statements)`);
    for (const statement of statements) {
      try {
        await connection.query(statement);
      } catch (error) {
        // MariaDB 10.11 supports ADD COLUMN IF NOT EXISTS but some hosts do not support ADD INDEX IF NOT EXISTS.
        if (error.code === "ER_DUP_FIELDNAME" || error.code === "ER_DUP_KEYNAME") continue;
        if (/IF NOT EXISTS/i.test(statement) && (error.code === "ER_PARSE_ERROR" || error.code === "ER_SYNTAX_ERROR")) {
          // Fall back to column-by-column / index-by-index checks.
          const table = /ALTER TABLE\s+`?(\w+)`?/i.exec(statement)?.[1];
          const parts = statement.slice(statement.indexOf("ADD ")).split(/,\s*(?=ADD )/i);
          for (const part of parts) {
            const col = /ADD COLUMN IF NOT EXISTS\s+`?(\w+)`?/i.exec(part)?.[1];
            const idx = /ADD (?:UNIQUE )?INDEX IF NOT EXISTS\s+`?(\w+)`?/i.exec(part)?.[1];
            if (col) {
              const [c] = await connection.query("SHOW COLUMNS FROM ?? LIKE ?", [table, col]);
              if (c.length) continue;
              await connection.query(`ALTER TABLE \`${table}\` ADD ${part.replace(/IF NOT EXISTS\s+/i, "")}`);
            } else if (idx) {
              const [i] = await connection.query("SHOW INDEX FROM ?? WHERE Key_name = ?", [table, idx]);
              if (i.length) continue;
              await connection.query(`ALTER TABLE \`${table}\` ADD ${part.replace(/IF NOT EXISTS\s+/i, "")}`);
            } else throw error;
          }
          continue;
        }
        throw error;
      }
    }
    await connection.execute("INSERT INTO schema_migrations (id) VALUES (?)", [id]);
    applied++;
  }
  console.log(`Done. Applied ${applied} migration(s).`);
} finally {
  await connection.end();
}
