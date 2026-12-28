import { connect } from "./db-env.mjs";

const db = await connect();
try {
  const [u] = await db.query("SELECT COUNT(*) AS n FROM users WHERE email LIKE 'gemex-http-%' AND deleted_at IS NULL");
  const [s] = await db.query("SELECT COUNT(*) AS n FROM sessions WHERE deleted_at IS NULL AND user_id IN (SELECT id FROM users WHERE email LIKE 'gemex-http-%')");
  console.log("leftover http-test users:", u[0].n, "sessions:", s[0].n);
} finally {
  await db.end();
}
