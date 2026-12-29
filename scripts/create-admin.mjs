// Creates (or resets) an admin account. The password is typed on the command line, so it is never saved in the code.
// Run: node --env-file=.env.local scripts/create-admin.mjs <email> <password>
import { randomBytes, scryptSync } from "node:crypto";
import mysql from "mysql2/promise";

const [email = "", password = ""] = process.argv.slice(2);
if (!email.includes("@") || password.length < 8) throw new Error("Give an email and a password of at least 8 characters.");
const address = email.trim().toLowerCase();

const salt = randomBytes(16);
const passwordHash = `scrypt:${salt.toString("hex")}:${scryptSync(password, salt, 64).toString("hex")}`;

const db = await mysql.createConnection({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT ?? 3306),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  ssl: process.env.DB_SSL === "true" ? { minVersion: "TLSv1.2" } : undefined,
  charset: "utf8mb4",
  timezone: "Z",
});

try {
  const [found] = await db.execute("SELECT id FROM users WHERE email = ? AND deleted_at IS NULL", [address]);
  if (found.length) {
    await db.execute("UPDATE users SET password_hash = ?, role = 'admin', email_verified_at = COALESCE(email_verified_at, UTC_TIMESTAMP()) WHERE id = ?",
      [passwordHash, found[0].id]);
    console.log(`Password reset for ${address}`);
  } else {
    await db.execute(
      `INSERT INTO users (full_name, email, password_hash, role, email_verified_at)
       VALUES ('GemEx Admin', ?, ?, 'admin', UTC_TIMESTAMP())`,
      [address, passwordHash]);
    console.log(`Admin account created: ${address}`);
  }
} finally {
  await db.end();
}
