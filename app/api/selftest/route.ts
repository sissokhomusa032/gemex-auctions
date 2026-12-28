import { randomUUID } from "node:crypto";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { actOnLot, readAuctionState, syncAuctionState } from "@/lib/bids";
import { getPool } from "@/lib/db";
import { checkRateLimit } from "@/lib/rate-limit";

export const maxDuration = 300;

export async function GET(request: Request) {
  const key = new URL(request.url).searchParams.get("key");
  if (!process.env.TEST_KEY || key !== process.env.TEST_KEY) return new Response(null, { status: 404 });
  if (!(await checkRateLimit("selftest", "all", 1, 60000, true))) return new Response("Wait one minute, then try again.", { status: 429 });

  const db = getPool();
  const run = `gemex-test-${Date.now()}`;
  const lines: string[] = [];
  const userIds: number[] = [];
  let auctionId = 0;
  let sessionId = 0;
  let failed = 0;
  const check = (name: string, ok: boolean, detail = "") => {
    if (!ok) failed++;
    lines.push(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
  };
  const insert = async (sql: string, values: (string | number)[]) => (await db.execute<ResultSetHeader>(sql, values))[0].insertId;

  try {
    const pingStart = Date.now();
    for (let i = 0; i < 5; i++) await db.execute("SELECT 1");
    const ping = Math.round((Date.now() - pingStart) / 5);

    for (let i = 0; i < 13; i++) {
      userIds.push(await insert(
        "INSERT INTO users (full_name, email, password_hash, email_verified_at, role) VALUES (?, ?, 'x', UTC_TIMESTAMP(), 'user')",
        [`${run}-${i}`, `${run}-${i}@example.invalid`]));
    }
    const [owner] = userIds;
    const [categories] = await db.execute<RowDataPacket[]>("SELECT id FROM auction_categories WHERE deleted_at IS NULL ORDER BY id LIMIT 1");
    const category = Number(categories[0].id);
    auctionId = await insert(
      "INSERT INTO auctions (title, description, location, starts_at, published_at, category_id, created_by) VALUES (?, 'Test', 'Test', UTC_TIMESTAMP(), UTC_TIMESTAMP(), ?, ?)",
      [run, category, owner]);
    const lotId = await insert(
      "INSERT INTO auction_lots (auction_id, category_id, name, description, specifications, starting_price, bid_increment, created_by) VALUES (?, ?, 'Test lot', '', '', '1000.00', '500.00', ?)",
      [auctionId, category, owner]);
    sessionId = await insert(
      "INSERT INTO live_sessions (auction_id, room_name, status, started_by, started_at, presented_lot_id, state_version, created_by) VALUES (?, ?, 'live', ?, UTC_TIMESTAMP(), ?, 1, ?)",
      [auctionId, run, owner, lotId, owner]);

    const item = { source: "lot" as const, id: lotId };
    await syncAuctionState(sessionId);
    const opened = await actOnLot(sessionId, item, owner, "open");
    check("Open bidding", !opened.error);
    const roundId = Number((await readAuctionState(db, sessionId))?.round_id);
    const times: number[] = [];
    const bid = async (user: number, amount: string, requestKey = randomUUID().replaceAll("-", "")) => {
      const start = Date.now();
      const result = await actOnLot(sessionId, item, userIds[user], "bid", { amount, roundId, requestKey });
      times.push(Date.now() - start);
      return result;
    };

    const first = await bid(1, "1000.00");
    check("Minimum bid accepted", !first.error, first.error ?? "");
    const custom = await bid(2, "2750.00");
    check("Higher custom bid accepted", !custom.error && custom.nextStr === "3250.00", custom.error ?? "");
    const low = await bid(3, "2750.00");
    check("Low bid rejected", low.error === "low", low.error ?? "accepted");
    const same = await Promise.all([bid(4, "4000.00"), bid(5, "4000.00")]);
    check("Same amount together: only one wins", same.filter((r) => !r.error).length === 1, same.map((r) => r.error ?? "accepted").join(", "));
    const repeat = randomUUID().replaceAll("-", "");
    const once = await bid(6, "5000.00", repeat);
    const twice = await bid(6, "5000.00", repeat);
    check("Double click makes one bid", !once.error && !twice.error && once.version === twice.version);

    const start = Date.now();
    const many = await Promise.all(Array.from({ length: 6 }, (_, i) => bid(7 + i, `${6000 + i * 500}.00`)));
    const burst = Date.now() - start;
    const state = await readAuctionState(db, sessionId);
    check("6 bids together: highest wins", !many[5].error && String(state?.highest_amount) === "8500.00" && many.every((r) => r.error !== "failed"),
      `highest ${state?.highest_amount}`);

    await actOnLot(sessionId, item, owner, "close");
    const late = await bid(1, "20000.00");
    check("Bid after close rejected", late.error === "closed", late.error ?? "accepted");

    lines.push("",
      `Server region: ${process.env.VERCEL_REGION ?? "local"}`,
      `Database round trip: ${ping} ms (good: under 10 ms)`,
      `First single bid: ${times[0]} ms (good: under 500 ms)`,
      `6 bids together: ${burst} ms`);
  } catch (error) {
    check("Test run", false, (error as { code?: string }).code ?? (error as Error).message);
  } finally {
    const clean = (sql: string, id: number) => db.execute(sql, [id]).catch(() => {});
    if (sessionId) {
      await clean("UPDATE live_sessions SET status = 'completed', deleted_at = UTC_TIMESTAMP() WHERE id = ?", sessionId);
      for (const table of ["live_bid_requests", "live_events", "live_auction_state"])
        await clean(`UPDATE ${table} SET deleted_at = UTC_TIMESTAMP() WHERE session_id = ?`, sessionId);
    }
    if (auctionId) {
      for (const table of ["live_bids", "live_lot_rounds", "auction_lots"])
        await clean(`UPDATE ${table} SET deleted_at = UTC_TIMESTAMP() WHERE auction_id = ?`, auctionId);
      await clean("UPDATE auctions SET deleted_at = UTC_TIMESTAMP() WHERE id = ?", auctionId);
    }
    for (const id of userIds) await clean("UPDATE users SET deleted_at = UTC_TIMESTAMP() WHERE id = ?", id);
  }

  return new Response(`${failed ? `${failed} CHECK(S) FAILED` : "ALL CHECKS PASSED"}\n\n${lines.join("\n")}\n`, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}
