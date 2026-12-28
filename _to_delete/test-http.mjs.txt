// HTTP-level checks for state/ETag/304, SSE catch-up, stream decision, heartbeat, health
// and read-fanout latency. Uses a temporary signed-in test user; deletes it afterwards.
import { createHash, randomBytes } from "node:crypto";
import { connect } from "./db-env.mjs";

const base = process.env.BASE_URL ?? "http://127.0.0.1:3000";
const db = await connect();
const tag = `gemex-http-${Date.now()}`;
const token = randomBytes(32).toString("base64url");
const hash = createHash("sha256").update(token).digest("hex");
const results = [];
let userId = null;
let sessionRowId = null;
const viewerIds = [];
const sessionIds = [];

function check(name, ok, detail = "") {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) process.exitCode = 1;
}

try {
  const [live] = await db.query("SELECT id, auction_id FROM live_sessions WHERE status = 'live' AND deleted_at IS NULL AND room_name NOT LIKE 'gemex-test-%' ORDER BY id DESC LIMIT 1");
  if (!live.length) throw new Error("No live session available");
  const sessionId = Number(live[0].id);
  const auctionId = Number(live[0].auction_id);

  const [u] = await db.query(
    "INSERT INTO users (full_name, email, password_hash, email_verified_at, role) VALUES (?, ?, 'x', UTC_TIMESTAMP(), 'user')",
    [`${tag} user`, `${tag}@example.invalid`]);
  userId = Number(u.insertId);
  const [s] = await db.query(
    "INSERT INTO sessions (user_id, token_hash, expires_at, created_by) VALUES (?, ?, UTC_TIMESTAMP() + INTERVAL 1 HOUR, ?)",
    [userId, hash, userId]);
  sessionRowId = Number(s.insertId);
  const headers = { Cookie: `session=${token}` };

  const health = await fetch(`${base}/api/health`);
  const healthJson = await health.json();
  check("health: 200 and database ok", health.status === 200 && healthJson.ok === true, JSON.stringify(healthJson.database?.pools));

  const unauth = await fetch(`${base}/api/live/${auctionId}/state?lang=en`);
  check("state: anonymous rejected with 401", unauth.status === 401);

  const state = await fetch(`${base}/api/live/${auctionId}/state?lang=en`, { headers });
  const stateJson = await state.json();
  const etag = state.headers.get("etag");
  check("state: 200 with ETag and authoritative version", state.status === 200 && Boolean(etag) && typeof stateJson.version === "number",
    `version=${stateJson.version}, etag=${etag}`);

  const cached = await fetch(`${base}/api/live/${auctionId}/state?lang=en`, { headers: { ...headers, "If-None-Match": etag } });
  check("state: versioned ETag yields 304", cached.status === 304);

  const stream = await fetch(`${base}/api/live/${auctionId}/stream`);
  const streamJson = await stream.json();
  check("stream: returns delivery decision", stream.status === 200 && ["livekit", "hls"].includes(streamJson.deliveryMode),
    JSON.stringify(streamJson));

  const heartbeat = await fetch(`${base}/api/live/${auctionId}/heartbeat`, {
    method: "POST", headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId, deliveryMode: streamJson.deliveryMode }),
  });
  const hbJson = await heartbeat.json();
  const [hbRows] = await db.query("SELECT COUNT(*) AS n FROM live_viewer_heartbeats WHERE session_id = ? AND user_id = ?", [sessionId, userId]);
  check("heartbeat: persists viewer presence", heartbeat.status === 200 && hbJson.ok === true && Number(hbRows[0].n) === 1);

  // SSE first event must carry the authoritative state from the database on connect/reconnect.
  const controller = new AbortController();
  const sseStart = Date.now();
  let sseData = "";
  try {
    const response = await fetch(`${base}/api/live/${auctionId}/events`, { headers, signal: controller.signal });
    if (response.status === 200) {
      const reader = response.body.getReader();
      const chunk = await reader.read();
      sseData = new TextDecoder().decode(chunk.value ?? new Uint8Array());
      controller.abort();
      reader.releaseLock().catch(() => {});
    } else sseData = `HTTP ${response.status}`;
  } catch (error) {
    if (!controller.signal.aborted) sseData = String(error);
  }
  const sseVersion = /"version":(\d+)/.exec(sseData)?.[1];
  check("events: SSE catch-up contains authoritative version", sseData.includes("event: auction") && Number(sseVersion) === stateJson.version,
    `firstEventMs=${Date.now() - sseStart}, version=${sseVersion}`);

  // Read fanout from distinct signed-in users: parallel state reads with the same ETag (304 path).
  const burst = await Promise.all(Array.from({ length: 200 }, () =>
    fetch(`${base}/api/live/${auctionId}/state?lang=en`, { headers: { ...headers, "If-None-Match": etag } })));
  const throttled = burst.filter((r) => r.status === 429).length;
  check("state: per-user rate limit rejects burst beyond 60/10s", throttled > 0, `429 count=${throttled}/200`);

  for (const n of [50, 200]) {
    const tokens = [];
    for (let i = 0; i < n; i++) {
      const t = randomBytes(32).toString("base64url");
      const h = createHash("sha256").update(t).digest("hex");
      const [u] = await db.query(
        "INSERT INTO users (full_name, email, password_hash, email_verified_at, role) VALUES (?, ?, 'x', UTC_TIMESTAMP(), 'user')",
        [`${tag} viewer ${i}`, `${tag}-v${i}@example.invalid`]);
      const uid = Number(u.insertId);
      viewerIds.push(uid);
      const [sess] = await db.query(
        "INSERT INTO sessions (user_id, token_hash, expires_at, created_by) VALUES (?, ?, UTC_TIMESTAMP() + INTERVAL 1 HOUR, ?)",
        [uid, h, uid]);
      sessionIds.push(Number(sess.insertId));
      tokens.push(t);
    }
    const t0 = Date.now();
    const responses = await Promise.all(tokens.map((t) =>
      fetch(`${base}/api/live/${auctionId}/state?lang=en`, { headers: { Cookie: `session=${t}`, "If-None-Match": etag } })));
    const ms = Date.now() - t0;
    const ok = responses.every((r) => r.status === 304 || r.status === 200);
    check(`${n} distinct viewers in parallel (versioned 304)`, ok,
      `${ms}ms total, ${(ms / n).toFixed(1)}ms/request average, statuses=${[...new Set(responses.map((r) => r.status))].join(",")}`);
  }

  console.log("\nTOTAL:", results.filter((r) => r.ok).length, "/", results.length, "checks passed");
} finally {
  if (userId) await db.query("UPDATE users SET deleted_at = UTC_TIMESTAMP() WHERE id = ?", [userId]).catch(() => {});
  if (sessionRowId) await db.query("UPDATE sessions SET deleted_at = UTC_TIMESTAMP() WHERE id = ?", [sessionRowId]).catch(() => {});
  if (viewerIds.length) await db.query(`UPDATE users SET deleted_at = UTC_TIMESTAMP() WHERE id IN (${viewerIds.map(() => "?").join(",")})`, viewerIds).catch(() => {});
  if (sessionIds.length) await db.query(`UPDATE sessions SET deleted_at = UTC_TIMESTAMP() WHERE id IN (${sessionIds.map(() => "?").join(",")})`, sessionIds).catch(() => {});
  await db.query("DELETE FROM live_viewer_heartbeats WHERE user_id = ?", [userId ?? 0]).catch(() => {});
  await db.end();
  process.exit(process.exitCode ?? 0);
}
