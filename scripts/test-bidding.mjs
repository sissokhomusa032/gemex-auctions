// Integration and concurrency tests against the real database and lib/bids.ts.
// Creates an isolated fixture (test auction, users, lots, session) and soft-deletes it afterwards.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createJiti } from "jiti";
import { connect, env, root } from "./db-env.mjs";

for (const [key, value] of Object.entries(env)) if (key.startsWith("DB_")) process.env[key] = value;
const stub = path.join(os.tmpdir(), "gemex-server-only-stub.mjs");
fs.writeFileSync(stub, "export default {};\n");
const jiti = createJiti(import.meta.url, { alias: { "server-only": stub, "@": root }, interopDefault: true });
const bids = await jiti.import(path.join(root, "lib/bids.ts"));
const stage = await jiti.import(path.join(root, "lib/stage.ts"));
const announce = (await jiti.import(path.join(root, "lib/announce.ts"))).announce;
const coordination = await jiti.import(path.join(root, "lib/coordination.ts"));

const db = await connect();
const runId = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
const key = (n) => `gemex-test-${runId}-${n}`;
const results = [];
let fixture = null;

let lastAt = Date.now();
function check(name, condition, detail = "") {
  const now = Date.now();
  results.push({ name, ok: Boolean(condition), detail });
  console.log(`${condition ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""} [${now - lastAt}ms]`);
  lastAt = now;
  if (!condition) process.exitCode = 1;
}

async function cleanup() {
  if (!fixture) return;
  const { sessionId, auctionId, userIds, lotIds } = fixture;
  const tables = [
    "live_bid_requests", "live_events", "live_bids", "live_lot_results", "live_lot_rounds",
    "live_viewer_heartbeats", "live_visits", "live_participants", "live_stream_sessions",
    "live_metrics", "live_auction_state", "live_sessions", "auction_lots", "auctions", "users",
  ];
  await Promise.all(tables.map(async (table) => {
    let where = "";
    let param = null;
    if (table === "users") { where = `email LIKE 'gemex-test-${runId}-%'`; param = null; }
    else if (table === "auctions") { where = "id = ?"; param = auctionId; }
    else if (["live_sessions", "live_auction_state", "live_viewer_heartbeats", "live_visits",
      "live_participants", "live_stream_sessions", "live_events", "live_bid_requests", "live_metrics"].includes(table)) {
      where = "session_id = ?"; param = sessionId;
    } else { where = "auction_id = ?"; param = auctionId; }
    const sql = table === "users"
      ? "UPDATE users SET deleted_at = UTC_TIMESTAMP() WHERE email LIKE ? AND deleted_at IS NULL"
      : `UPDATE ${table} SET deleted_at = UTC_TIMESTAMP(), deleted_by = ? WHERE ${where} AND deleted_at IS NULL`;
    const params = table === "users" ? [`gemex-test-${runId}-%`] : [userIds[0], param];
    await db.query(sql, params).catch(() => {});
  }));
  void lotIds;
}

try {
  // Remove leftovers from any earlier interrupted fixture run (never touches real data).
  await db.query("UPDATE users SET deleted_at = UTC_TIMESTAMP() WHERE email LIKE 'gemex-test-%' AND deleted_at IS NULL").catch(() => {});
  await db.query("UPDATE auctions SET deleted_at = UTC_TIMESTAMP() WHERE title LIKE 'gemex-test-%' AND deleted_at IS NULL").catch(() => {});
  await db.query("UPDATE live_sessions SET deleted_at = UTC_TIMESTAMP() WHERE room_name LIKE 'gemex-test-%' AND deleted_at IS NULL").catch(() => {});
  const [cats] = await db.query("SELECT id FROM auction_categories WHERE deleted_at IS NULL ORDER BY id LIMIT 1");
  const categoryId = Number(cats[0].id);
  const [owner] = await db.query(
    "INSERT INTO users (full_name, email, password_hash, email_verified_at, role, created_by) VALUES (?, ?, 'x', UTC_TIMESTAMP(), 'user', NULL)",
    [key("owner"), `${key("owner")}@example.invalid`]);
  const ownerId = Number(owner.insertId);
  const userIds = [ownerId];
  for (let i = 1; i <= 70; i++) {
    const [u] = await db.query(
      "INSERT INTO users (full_name, email, password_hash, email_verified_at, role, created_by) VALUES (?, ?, 'x', UTC_TIMESTAMP(), 'user', ?)",
      [`${key("bidder")}${i}`, `${key("bidder")}${i}@example.invalid`, ownerId]);
    userIds.push(Number(u.insertId));
  }
  const [auc] = await db.query(
    "INSERT INTO auctions (title, description, location, starts_at, published_at, category_id, created_by) VALUES (?, 'Test fixture', 'Dar es Salaam', UTC_TIMESTAMP(), UTC_TIMESTAMP(), ?, ?)",
    [key("auction"), categoryId, ownerId]);
  const auctionId = Number(auc.insertId);
  const lotIds = [];
  for (let i = 1; i <= 5; i++) {
    const [lot] = await db.query(
      "INSERT INTO auction_lots (auction_id, category_id, name, description, specifications, starting_price, bid_increment, created_by) VALUES (?, ?, ?, '', '', '1000.00', '500.00', ?)",
      [auctionId, categoryId, `Test Lot ${i}`, ownerId]);
    lotIds.push(Number(lot.insertId));
  }
  const [ses] = await db.query(
    "INSERT INTO live_sessions (auction_id, room_name, status, started_by, started_at, presented_lot_id, state_version, created_by) VALUES (?, ?, 'live', ?, UTC_TIMESTAMP(), ?, 1, ?)",
    [auctionId, key("room"), ownerId, lotIds[0], ownerId]);
  const sessionId = Number(ses.insertId);
  fixture = { sessionId, auctionId, userIds, lotIds };
  const item = { source: "lot", id: lotIds[0] };
  const bid = (i, amount, requestKey, version) => bids.actOnLot(sessionId, item, userIds[i], "bid", { amount, roundId: currentRound(), requestKey, version });
  let currentRoundValue = null;
  const currentRound = () => currentRoundValue;
  let version = 0;

  await bids.syncAuctionState(sessionId);
  const opened = await bids.actOnLot(sessionId, item, ownerId, "open");
  check("fixture: round opened", !opened.error && opened.broadcast.status === "open", JSON.stringify(opened.broadcast?.next));
  const startState = await bids.roundSnapshot(sessionId);
  currentRoundValue = startState.roundId;
  version = startState.version;

  // 1. Minimum bid accepted.
  const k1 = "a".repeat(32);
  const r1 = await bid(1, "1000.00", k1, version);
  check("1. minimum bid accepted", !r1.error && r1.highestStr === "1000.00" && r1.nextStr === "1500.00" && r1.version === version + 1,
    JSON.stringify({ error: r1.error, highest: r1.highestStr, next: r1.nextStr, version: r1.version }));
  check("1b. broadcast matches committed bid", r1.broadcast?.type === "bid" && r1.broadcast.highest === "1000.00" && r1.broadcast.version === r1.version);
  version = r1.version;

  // 2. Higher custom bid not a multiple of the increment.
  const r2 = await bid(2, "2750.00", "b".repeat(32), version);
  check("2. arbitrary higher custom bid accepted", !r2.error && r2.highestStr === "2750.00" && r2.nextStr === "3250.00", JSON.stringify(r2));
  version = r2.version;

  // 3. Below-minimum bid rejected with current figures.
  const r3 = await bid(3, "2750.00", "c".repeat(32), version);
  check("3. below minimum rejected with latest quote", r3.error === "low" && r3.highestStr === "2750.00" && r3.nextStr === "3250.00" && r3.version === version,
    JSON.stringify({ error: r3.error, highest: r3.highestStr, next: r3.nextStr, version: r3.version }));

  // 4. Competing bid while typing: stale version rejected, updated amount accepted after explicit version refresh.
  const typedVersion = version;
  const competitor = await bid(4, "3400.00", "d".repeat(32), version);
  check("4a. competing bid raises minimum to 3900.00", !competitor.error && competitor.nextStr === "3900.00", JSON.stringify(competitor));
  version = competitor.version;
  const staleAttempt = await bid(5, "3250.00", "e".repeat(32), typedVersion);
  check("4b. stale typed amount rejected with new figures", staleAttempt.error === "low" && staleAttempt.highestStr === "3400.00" && staleAttempt.nextStr === "3900.00",
    JSON.stringify({ error: staleAttempt.error, highest: staleAttempt.highestStr, next: staleAttempt.nextStr }));
  const updated = await bid(5, "3900.00", "f".repeat(32), version);
  check("4c. explicitly confirmed updated amount accepted", !updated.error && updated.highestStr === "3900.00" && updated.nextStr === "4400.00", JSON.stringify(updated));
  version = updated.version;

  // 5. Simultaneous identical amounts from two different bidders.
  const same = "4400.00";
  const [s1, s2] = await Promise.all([
    bid(6, same, "1".repeat(32), version),
    bid(7, same, "2".repeat(32), version),
  ]);
  const acceptedSame = [s1, s2].filter((r) => !r.error);
  const rejectedSame = [s1, s2].filter((r) => r.error);
  check("5. simultaneous identical amount: exactly one accepted", acceptedSame.length === 1 && rejectedSame.length === 1,
    JSON.stringify([s1.error, s2.error]));
  check("5b. duplicate amount is absent from live_bids", (await db.query("SELECT COUNT(*) AS n FROM live_bids WHERE round_id = ? AND amount = ?", [currentRound(), same]))[0][0].n === 1);
  version = Math.max(s1.version ?? 0, s2.version ?? 0, version + 1);
  // Sync exact version after concurrency.
  version = (await bids.roundSnapshot(sessionId)).version;

  // 6. Simultaneous different amounts.
  const [d1, d2] = await Promise.all([
    bid(8, "5000.00", "3".repeat(32), version),
    bid(9, "6000.00", "4".repeat(32), version),
  ]);
  check("6. simultaneous different amounts: higher wins, lower only if it arrived first",
    !d2.error && (!d1.error ? d1.version < d2.version : d1.error === "low"),
    JSON.stringify([{ error: d1.error, v: d1.version }, { error: d2.error, v: d2.version }]));
  version = (await bids.roundSnapshot(sessionId)).version;

  // 7. Duplicate submission with the same request key (idempotency).
  const replayKey = "7".repeat(32);
  const first = await bid(10, "7000.00", replayKey, version);
  const replay = await bid(10, "7000.00", replayKey, version);
  const bidRows = (await db.query("SELECT COUNT(*) AS n FROM live_bids WHERE user_id = ? AND request_key = ?", [userIds[10], replayKey]))[0][0].n;
  check("7. duplicate submission replayed without a second bid", !first.error && !replay.error && replay.version === first.version && replay.broadcast === null && bidRows === 1,
    JSON.stringify({ first: first.error, replay: replay.error, sameVersion: replay.version === first.version, bidRows }));
  version = (await bids.roundSnapshot(sessionId)).version;

  // 8. Reconnecting viewer reads the authoritative state.
  const snap = await bids.roundSnapshot(sessionId);
  const authoritative = bids.broadcastFromState(await bids.readAuctionState(db, sessionId));
  check("8. reconnecting viewer receives authoritative version and highest",
    snap.version === authoritative.version && snap.highestStr === authoritative.highest && snap.nextStr === authoritative.next && snap.count === authoritative.count,
    JSON.stringify({ version: snap.version, highest: snap.highestStr, count: snap.count }));

  // 11. Real-time channel receives committed broadcast.
  const received = [];
  const unsub = await coordination.subscribeAuction(sessionId, (p) => received.push(p));
  const rt = await bid(11, "8000.00", "8".repeat(32), version);
  await announce(sessionId, rt.broadcast);
  await new Promise((r) => setTimeout(r, 10));
  unsub();
  check("11. real-time broadcast delivered after commit", !rt.error && received.length >= 1 && received[received.length - 1].version === rt.version && received[received.length - 1].highest === "8000.00",
    JSON.stringify(received.length));
  version = (await bids.roundSnapshot(sessionId)).version;

  // 9. Bidding closes while submission is in flight.
  const closeResult = await bids.actOnLot(sessionId, item, ownerId, "close");
  const late = await bid(12, "9000.00", "9".repeat(32), version);
  check("9. bid after close rejected with latest figures", !closeResult.error && (late.error === "closed" || late.error === "stale") && late.highestStr === "8000.00",
    JSON.stringify({ close: closeResult.error, late: late.error, highest: late.highestStr }));

  // Reopen for the changing-lot scenario.
  const reopened = await bids.actOnLot(sessionId, item, ownerId, "open");
  const reopenedSnap = await bids.roundSnapshot(sessionId);
  currentRoundValue = reopenedSnap.roundId;
  version = reopenedSnap.version;
  const beforeMove = await bid(13, "9500.00", "a1".repeat(16), version);
  check("10a. bid before lot change accepted", !reopened.error && !beforeMove.error, JSON.stringify({ reopen: reopened.error, bid: beforeMove.error }));
  await bids.actOnLot(sessionId, item, ownerId, "close");
  const moved = await stage.presentLot(sessionId, lotIds[1], ownerId);
  await bids.syncAuctionState(sessionId);
  const oldLot = await bid(14, "10000.00", "b1".repeat(16), beforeMove.version);
  check("10b. bid for previous lot rejected as moved", moved && oldLot.error === "moved", JSON.stringify({ moved, error: oldLot.error }));
  const secondItem = { source: "lot", id: lotIds[1] };
  const openedSecond = await bids.actOnLot(sessionId, secondItem, ownerId, "open");
  const secondRound = (await bids.readAuctionState(db, sessionId)).round_id;
  const onSecond = await bids.actOnLot(sessionId, secondItem, userIds[15], "bid",
    { amount: "1000.00", roundId: Number(secondRound), requestKey: "c1".repeat(16), version: openedSecond.broadcast?.version });
  check("10c. bidding works on the new lot", !onSecond.error && onSecond.highestStr === "1000.00", JSON.stringify(onSecond.error));
  await bids.actOnLot(sessionId, secondItem, ownerId, "close");

  // 12. Increasing concurrent bid load on dedicated lots/rounds.
  const loadResults = [];
  let loadIdx = 0;
  for (const [label, count] of [["10 concurrent bidders", 10], ["25 concurrent bidders", 25], ["50 concurrent bidders", 50]]) {
    const loadItem = { source: "lot", id: lotIds[2 + loadIdx++] };
    const presented = await stage.presentLot(sessionId, loadItem.id, ownerId);
    await bids.syncAuctionState(sessionId);
    const openedLoad = await bids.actOnLot(sessionId, loadItem, ownerId, "open");
    const roundId = Number((await bids.readAuctionState(db, sessionId)).round_id);
    const startVersion = openedLoad.broadcast?.version ?? (await bids.roundSnapshot(sessionId)).version;
    const t0 = Date.now();
    const attempts = await Promise.all(Array.from({ length: count }, (_, i) => bids.actOnLot(sessionId, loadItem, userIds[16 + i], "bid",
      { amount: (1000 + i * 500).toFixed(2), roundId, requestKey: `${runId}${(loadIdx * 100 + i).toString(16).padStart(8, "0")}${"a".repeat(16)}`.slice(0, 36), version: startVersion })));
    const elapsed = Date.now() - t0;
    const ok = attempts.filter((r) => !r.error).length;
    const snapAfter = await bids.roundSnapshot(sessionId);
    const bidsInRound = (await db.query("SELECT COUNT(*) AS n, MAX(amount) AS high, COUNT(DISTINCT amount) AS uniq FROM live_bids WHERE round_id = ?", [roundId]))[0][0];
    const consistent = presented && !openedLoad.error && ok >= 1 && Number(bidsInRound.n) === ok && Number(bidsInRound.uniq) === ok
      && attempts.every((r) => r.error !== "failed")
      && snapAfter.highestStr === String(bidsInRound.high) && snapAfter.count === Number(bidsInRound.n)
      && snapAfter.version === Number((await bids.readAuctionState(db, sessionId)).state_version);
    loadResults.push({ label, count, elapsedMs: elapsed, accepted: ok, consistent });
    check(`12. ${label} (same starting version)`, consistent, `${elapsed}ms, ${ok}/${count} accepted, loadErrors=${attempts.filter((r) => r.error === "failed").length}`);
    await bids.actOnLot(sessionId, loadItem, ownerId, "close");
  }

  console.log("\nLOAD MEASUREMENTS:", JSON.stringify(loadResults));
  console.log("TOTAL:", results.filter((r) => r.ok).length, "/", results.length, "checks passed");
} finally {
  await cleanup();
  await db.end();
  process.exit(process.exitCode ?? 0);
}
