import "server-only";
import type { PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import type { AuctionBroadcast, BiddingState, DeliveryMode } from "./broadcast";
import { getPool, getReadPool } from "./db";
import { metric } from "./metrics";

export type BidAction = "open" | "close" | "confirm" | "unsold" | "bid";
export type BidError = "denied" | "moved" | "stale" | "low" | "closed" | "slow" | "failed" | null;
export type BidInput = { amount: string; roundId: number; requestKey: string; version?: number };
// Monetary figures are exact decimal strings; numeric copies are kept for existing UI callers.
export type BidResult = {
  error: BidError;
  highest?: number | null;
  next?: number;
  highestStr?: string | null;
  nextStr?: string;
  roundId?: number | null;
  version?: number;
  count?: number;
  broadcast?: AuctionBroadcast | null;
};
export type ItemRef = { source: "lot" | "manual"; id: number };
export type BidEntry = { name: string; amount: number; amountStr: string; at: string; mine: boolean };
export type Bidding = {
  state: BiddingState;
  roundId: number | null;
  version: number;
  roundVersion: number;
  bids: BidEntry[];
  count: number;
  next: number;
  nextStr: string;
  highest: number | null;
  highestStr: string | null;
  highestUserId: number | null;
  winnerUserId: number | null;
  canBid: boolean;
};
type RoundRow = Omit<BidEntry, "mine"> & { userId: number };
type RoundSnapshot = Omit<Bidding, "bids" | "canBid"> & { bids: RoundRow[] };

const AMOUNT_RE = /^\d{1,13}(\.\d{1,2})?$/;
const MAX_CENTS = 999999999999999n; // DECIMAL(15,2)

// Money is compared as whole cents in BigInt, never as floating point.
export const cents = (value: string): bigint => {
  if (!AMOUNT_RE.test(value)) throw new Error("Invalid amount");
  const [whole, part = ""] = value.split(".");
  const result = BigInt(whole) * 100n + BigInt(part.padEnd(2, "0"));
  if (result > MAX_CENTS) throw new Error("Amount too large");
  return result;
};
export const decimal = (value: bigint): string => `${value / 100n}.${String(value % 100n).padStart(2, "0")}`;
export const minimumCents = (top: string | null, start: string, step: string): bigint =>
  top === null ? cents(start) : cents(top) + cents(step);
export const nextDecimal = (top: string | null, start: string, step: string): string =>
  decimal(minimumCents(top, start, step));

// Column/table names come from a fixed pair, never from the request.
const column = (item: ItemRef) => (item.source === "manual" ? "manual_lot_id" : "lot_id");
const tableOf = (item: ItemRef) => (item.source === "manual" ? "live_manual_lots" : "auction_lots");
const iso = (value: Date | string | number | null | undefined) =>
  value ? new Date(value).toISOString() : new Date().toISOString();

export type AuctionStateRow = {
  id: number; session_id: number; auction_id: number; state_version: number;
  round_id: number | null; round_version: number; status: BiddingState; auction_status: string;
  current_lot_source: "lot" | "manual" | null; current_lot_id: number | null;
  highest_bid_id: number | null; highest_amount: string | null; highest_user_id: number | null;
  bid_count: number; next_amount: string; winner_user_id: number | null; delivery_mode: DeliveryMode;
  updated_at: Date;
};

export async function readAuctionState(db: PoolConnection | ReturnType<typeof getReadPool>, sessionId: number): Promise<AuctionStateRow | null> {
  const [rows] = await db.execute<RowDataPacket[]>(
    "SELECT * FROM live_auction_state WHERE session_id = ? AND deleted_at IS NULL", [sessionId]);
  return (rows[0] as unknown as AuctionStateRow) ?? null;
}

// Rebuilds the single authoritative row for a session. Called on stage/status changes and once for older sessions.
export async function syncAuctionState(sessionId: number, db?: PoolConnection): Promise<AuctionStateRow | null> {
  const conn = db ?? await getPool().getConnection();
  const own = !db;
  try {
    if (own) {
      await conn.query("SET TRANSACTION ISOLATION LEVEL READ COMMITTED");
      await conn.beginTransaction();
      await conn.execute("SELECT id FROM live_sessions WHERE id = ? FOR UPDATE", [sessionId]);
    }
    const [sessions] = await conn.execute<RowDataPacket[]>(
      `SELECT s.id, s.auction_id, s.status, s.state_version, s.presented_lot_id, s.presented_manual_id,
              l.starting_price, l.bid_increment, m.starting_price AS manual_start, m.bid_increment AS manual_step
       FROM live_sessions s
       LEFT JOIN auction_lots l ON l.id = s.presented_lot_id AND l.deleted_at IS NULL
       LEFT JOIN live_manual_lots m ON m.id = s.presented_manual_id AND m.deleted_at IS NULL
       WHERE s.id = ? AND s.deleted_at IS NULL`, [sessionId]);
    const s = sessions[0];
    if (!s) {
      if (own) await conn.rollback();
      return null;
    }
    const source: "lot" | "manual" | null = s.presented_manual_id ? "manual" : s.presented_lot_id ? "lot" : null;
    const currentLotId = source === "manual" ? Number(s.presented_manual_id) : source === "lot" ? Number(s.presented_lot_id) : null;
    const col = source === "manual" ? "manual_lot_id" : "lot_id";
    const [rounds] = await conn.execute<RowDataPacket[]>(
      `SELECT id, status, outcome, version, highest_bid_id, highest_amount, highest_user_id, bid_count, next_amount
       FROM live_lot_rounds WHERE session_id = ? AND ${col} = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT 1`,
      [sessionId, currentLotId ?? 0]);
    const round = rounds[0];
    const start = String(source === "manual" ? s.manual_start ?? "0.00" : s.starting_price ?? "0.00");
    const step = String(source === "manual" ? s.manual_step ?? "0.00" : s.bid_increment ?? "0.00");
    let highest: string | null = round?.highest_amount ? String(round.highest_amount) : null;
    let highestBidId: number | null = round?.highest_bid_id ? Number(round.highest_bid_id) : null;
    let highestUserId: number | null = round?.highest_user_id ? Number(round.highest_user_id) : null;
    let bidCount = round ? Number(round.bid_count) : 0;
    if (round && highest === null) {
      const [top] = await conn.execute<RowDataPacket[]>(
        "SELECT id, user_id, amount FROM live_bids WHERE round_id = ? AND deleted_at IS NULL ORDER BY amount DESC, id DESC LIMIT 1",
        [round.id]);
      if (top[0]) {
        highest = String(top[0].amount);
        highestBidId = Number(top[0].id);
        highestUserId = Number(top[0].user_id);
      }
      const [total] = await conn.execute<RowDataPacket[]>(
        "SELECT COUNT(*) AS n FROM live_bids WHERE round_id = ? AND deleted_at IS NULL", [round.id]);
      bidCount = Number(total[0].n);
    }
    const next = round?.next_amount ? String(round.next_amount)
      : currentLotId && cents(step) > 0n ? nextDecimal(highest, start, step) : "0.00";
    const roundStatus = !round ? "none" : round.status === "open" ? "open" : (round.outcome ?? "closed") as BiddingState;
    const winner = roundStatus === "sold" && highestUserId ? highestUserId : null;
    const existing = await readAuctionState(conn, sessionId);
    const version = Math.max(Number(existing?.state_version ?? 0), Number(s.state_version ?? 0));
    await conn.execute(
      `INSERT INTO live_auction_state
         (session_id, auction_id, state_version, round_id, round_version, status, auction_status,
          current_lot_source, current_lot_id, highest_bid_id, highest_amount, highest_user_id,
          bid_count, next_amount, winner_user_id, delivery_mode, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
       ON DUPLICATE KEY UPDATE
         state_version = VALUES(state_version), round_id = VALUES(round_id), round_version = VALUES(round_version),
         status = VALUES(status), auction_status = VALUES(auction_status),
         current_lot_source = VALUES(current_lot_source), current_lot_id = VALUES(current_lot_id),
         highest_bid_id = VALUES(highest_bid_id), highest_amount = VALUES(highest_amount),
         highest_user_id = VALUES(highest_user_id), bid_count = VALUES(bid_count),
         next_amount = VALUES(next_amount), winner_user_id = VALUES(winner_user_id),
         delivery_mode = VALUES(delivery_mode), updated_by = NULL`,
      [sessionId, Number(s.auction_id), version, round ? Number(round.id) : null, round ? Number(round.version) : 0,
        roundStatus, String(s.status), source, currentLotId, highestBidId, highest, highestUserId,
        bidCount, next, winner, existing?.delivery_mode ?? "livekit"],
    );
    const rebuilt = await readAuctionState(conn, sessionId);
    if (own) await conn.commit();
    return rebuilt;
  } catch (error) {
    if (own) await conn.rollback().catch(() => {});
    throw error;
  } finally {
    if (own) conn.release();
  }
}

export function broadcastFromState(state: AuctionStateRow, type: AuctionBroadcast["type"] = "state"): AuctionBroadcast {
  return {
    type,
    sessionId: Number(state.session_id),
    version: Number(state.state_version),
    roundId: state.round_id === null ? null : Number(state.round_id),
    roundVersion: Number(state.round_version),
    status: state.status,
    auctionStatus: state.auction_status,
    currentLot: state.current_lot_source && state.current_lot_id ? `${state.current_lot_source}:${state.current_lot_id}` : null,
    highest: state.highest_amount === null ? null : String(state.highest_amount),
    next: String(state.next_amount),
    highestUserId: state.highest_user_id === null ? null : Number(state.highest_user_id),
    name: null,
    at: iso(state.updated_at),
    count: Number(state.bid_count),
    winnerUserId: state.winner_user_id === null ? null : Number(state.winner_user_id),
    deliveryMode: state.delivery_mode ?? "livekit",
    serverTime: new Date().toISOString(),
  };
}

const topBids = async (db: PoolConnection | ReturnType<typeof getReadPool>, roundId: number) => {
  const [rows] = await db.execute<RowDataPacket[]>(
    `SELECT b.user_id, b.amount, b.created_at, u.full_name FROM live_bids b JOIN users u ON u.id = b.user_id
     WHERE b.round_id = ? AND b.deleted_at IS NULL ORDER BY b.amount DESC, b.id DESC LIMIT 10`, [roundId]);
  return rows;
};

// One shared read for all viewers: authoritative state row + top 10 bids, at most two queries.
export async function roundSnapshot(sessionId: number): Promise<RoundSnapshot | null> {
  const db = getReadPool();
  let state = await readAuctionState(db, sessionId);
  if (!state) state = await syncAuctionState(sessionId);
  if (!state) return null;
  const rows = state.round_id ? await topBids(db, Number(state.round_id)) : [];
  return {
    state: state.status,
    roundId: state.round_id === null ? null : Number(state.round_id),
    version: Number(state.state_version),
    roundVersion: Number(state.round_version),
    bids: rows.map((r) => ({
      userId: Number(r.user_id),
      name: String(r.full_name),
      amount: Number(r.amount),
      amountStr: String(r.amount),
      at: iso(r.created_at),
    })),
    count: Number(state.bid_count),
    next: Number(state.next_amount),
    nextStr: String(state.next_amount),
    highest: state.highest_amount === null ? null : Number(state.highest_amount),
    highestStr: state.highest_amount === null ? null : String(state.highest_amount),
    highestUserId: state.highest_user_id === null ? null : Number(state.highest_user_id),
    winnerUserId: state.winner_user_id === null ? null : Number(state.winner_user_id),
  };
}

// Adds what only this viewer may know. The owner and moderators (canModerate) never bid.
export function viewerBidding(snapshot: RoundSnapshot, userId: number, canModerate: boolean): Bidding {
  const { bids, ...figures } = snapshot;
  return {
    ...figures,
    bids: bids.map(({ userId: bidder, ...bid }) => ({ ...bid, mine: bidder === userId })),
    canBid: figures.state === "open" && !canModerate && figures.highestUserId !== userId,
  };
}

async function tooFast(userId: number) {
  const [rows] = await getReadPool().execute<RowDataPacket[]>(
    `SELECT COUNT(*) AS n FROM live_events WHERE user_id = ? AND created_at > UTC_TIMESTAMP() - INTERVAL 10 SECOND
     AND action IN ('bid_accepted','bid_rejected')`, [userId]);
  return Number(rows[0].n) >= 20;
}

const quoteFromState = (state: AuctionStateRow | null): { highest: string | null; next: string; version: number; roundId: number | null } => ({
  highest: state?.highest_amount ?? null,
  next: state?.next_amount ?? "0.00",
  version: Number(state?.state_version ?? 0),
  roundId: state?.round_id === null || state?.round_id === undefined ? null : Number(state.round_id),
});

async function recordRejection(sessionId: number, auctionId: number, userId: number, bid: BidInput, error: Exclude<BidError, null>, state: AuctionStateRow | null) {
  const quote = quoteFromState(state);
  const pool = getPool();
  // An idempotent replay of an already rejected request must not duplicate the audit trail.
  const [known] = await pool.execute<RowDataPacket[]>(
    "SELECT id FROM live_bid_requests WHERE user_id = ? AND request_key = ?", [userId, bid.requestKey]);
  if (known[0]) return quote;
  // "failed" is a temporary server fault, not a decision. Storing it would refuse every retry of the same bid.
  if (error === "failed") return quote;
  await pool.execute(
    `INSERT INTO live_bid_requests
       (session_id, auction_id, round_id, user_id, request_key, amount, outcome, reason, highest_amount, next_amount, response_version, created_by)
     VALUES (?, ?, ?, ?, ?, ?, 'rejected', ?, ?, ?, ?, ?)`,
    [sessionId, auctionId, bid.roundId, userId, bid.requestKey, bid.amount, error, quote.highest, quote.next, quote.version, userId],
  ).catch(() => {});
  await pool.execute(
    `INSERT INTO live_events (session_id, user_id, action, details, created_by)
     VALUES (?, ?, 'bid_rejected', ?, ?)`,
    [sessionId, userId, JSON.stringify({ round: bid.roundId, amount: bid.amount, key: bid.requestKey, reason: error,
      highest: quote.highest, next: quote.next, version: quote.version }), userId],
  ).catch(() => {});
  return quote;
}

// Every change locks the session row first, so bids and auctioneer actions happen one at a time.
async function transact<T>(sessionId: number, work: (db: PoolConnection) => Promise<{ error: BidError; value?: T }>): Promise<{ error: BidError; code?: string; value?: T }> {
  for (let attempt = 1; ; attempt++) {
    const db = await getPool().getConnection();
    try {
      // Each read must see what the previous lock holder committed (MySQL / MariaDB / TiDB).
      await db.query("SET TRANSACTION ISOLATION LEVEL READ COMMITTED");
      await db.beginTransaction();
      const result = await work(db);
      if (result.error) await db.rollback();
      else await db.commit();
      return result;
    } catch (error) {
      await db.rollback().catch(() => {});
      const code = (error as { code?: string }).code;
      // A deadlock or lock timeout wrote nothing, so it is safe to try again.
      if (attempt < 4 && (code === "ER_LOCK_DEADLOCK" || code === "ER_LOCK_WAIT_TIMEOUT")) continue;
      metric("bid_errors");
      console.error("Bidding failed:", code);
      return { error: "failed", code };
    } finally {
      db.release();
    }
  }
}

export async function actOnLot(sessionId: number, item: ItemRef, userId: number, action: BidAction, bid?: BidInput): Promise<BidResult> {
  if (action !== "bid") {
    const { error, value } = await transact<AuctionBroadcast | null>(sessionId, (db) => applyHost(db, sessionId, item, userId, action));
    return { error, broadcast: value };
  }
  if (!bid || !AMOUNT_RE.test(bid.amount)) return { error: "denied" };
  const started = Date.now();
  if (await tooFast(userId)) {
    metric("bid_rejected");
    const state = await readAuctionState(getReadPool(), sessionId);
    return { error: "slow", ...quoteNumeric(quoteFromState(state)) };
  }
  const { error: rawError, code, value } = await transact<{ result: BidResult; broadcast: AuctionBroadcast | null }>(sessionId, (db) => applyBid(db, sessionId, item, userId, bid));
  // Database uniqueness is the last line of defence against simultaneous identical amounts.
  let error = rawError;
  if (code === "ER_DUP_ENTRY") {
    const [prior] = await getReadPool().execute<RowDataPacket[]>(
      "SELECT round_id, amount, outcome FROM live_bid_requests WHERE user_id = ? AND request_key = ?", [userId, bid.requestKey]);
    if (prior[0] && Number(prior[0].round_id) === bid.roundId && String(prior[0].amount) === String(bid.amount)
      && prior[0].outcome === "accepted") error = null;
    else error = "stale";
  }
  metric(error ? "bid_rejected" : "bid_accepted");
  metric("bid_latency_ms", Date.now() - started);
  if (!error) {
    if (value) return { ...value.result, broadcast: value.broadcast };
    const state = await readAuctionState(getReadPool(), sessionId).catch(() => null);
    return { error: null, ...quoteNumeric(quoteFromState(state)) };
  }
  // Written after the rollback, so a refused bid stays in the history. A logging failure never changes the result.
  const finalError = error;
  const state = await readAuctionState(getReadPool(), sessionId).catch(() => null);
  const quote = await recordRejection(sessionId, Number(state?.auction_id ?? 0), userId, bid, finalError, state);
  return { error: finalError, ...quoteNumeric(quote) };
}

function quoteNumeric(quote: { highest: string | null; next: string; version: number; roundId: number | null }) {
  return {
    highest: quote.highest === null ? null : Number(quote.highest),
    highestStr: quote.highest,
    next: Number(quote.next),
    nextStr: quote.next,
    version: quote.version,
    roundId: quote.roundId,
  };
}

async function applyHost(db: PoolConnection, sessionId: number, item: ItemRef, userId: number, action: Exclude<BidAction, "bid">): Promise<{ error: BidError; value?: AuctionBroadcast | null }> {
  const [locked] = await db.execute<RowDataPacket[]>(
    "SELECT id, auction_id, status, state_version FROM live_sessions WHERE id = ? AND deleted_at IS NULL FOR UPDATE", [sessionId]);
  const s = locked[0];
  if (!s) return { error: "moved" };
  const join = item.source === "manual"
    ? "JOIN live_manual_lots l ON l.id = s.presented_manual_id AND l.session_id = s.id AND l.deleted_at IS NULL"
    : "JOIN auction_lots l ON l.id = s.presented_lot_id AND l.auction_id = s.auction_id AND l.deleted_at IS NULL";
  const [rows] = await db.execute<RowDataPacket[]>(
    `SELECT s.status, s.auction_id, a.created_by, a.published_at, l.starting_price, l.bid_increment
     FROM live_sessions s JOIN auctions a ON a.id = s.auction_id ${join}
     WHERE s.id = ? AND l.id = ? AND s.deleted_at IS NULL AND a.deleted_at IS NULL`, [sessionId, item.id]);
  const lot = rows[0];
  if (!lot || Number(lot.created_by) !== userId) return { error: "denied" };
  const lotId = item.source === "lot" ? item.id : null;
  const col = column(item);
  const [rounds] = await db.execute<RowDataPacket[]>(
    `SELECT id, status, outcome, version, highest_bid_id, highest_amount, highest_user_id, bid_count, next_amount
     FROM live_lot_rounds WHERE session_id = ? AND ${col} = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT 1`, [sessionId, item.id]);
  const round = rounds[0];
  let roundId = round ? Number(round.id) : 0;

  if (action === "open") {
    // A closed round without an outcome (or an unsold round) can be opened again.
    if (s.status !== "live" || (round && round.outcome && round.outcome !== "unsold")) return { error: "denied" };
    const [made] = await db.execute<ResultSetHeader>(
      `INSERT INTO live_lot_rounds (session_id, auction_id, ${col}, status, opened_at, created_by)
       VALUES (?, ?, ?, 'open', UTC_TIMESTAMP(), ?)`, [sessionId, Number(s.auction_id), item.id, userId]);
    roundId = made.insertId;
  } else if (action === "close") {
    if (round?.status !== "open") return { error: "denied" };
    await db.execute("UPDATE live_lot_rounds SET status = 'closed', closed_at = UTC_TIMESTAMP(), updated_by = ? WHERE id = ?", [userId, round.id]);
  } else {
    if (!round || round.outcome) return { error: "denied" };
    if (action === "confirm") {
      if (round.status !== "closed" || !round.highest_bid_id || !round.highest_amount || !round.highest_user_id) return { error: "denied" };
      await db.execute(
        `INSERT INTO live_lot_results (round_id, auction_id, ${col}, bid_id, winner_user_id, amount, confirmed_at, created_by)
         VALUES (?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(), ?)`,
        [round.id, Number(s.auction_id), item.id, Number(round.highest_bid_id), Number(round.highest_user_id), String(round.highest_amount), userId]);
    } else if (round.highest_amount) return { error: "denied" };
    await db.execute(
      "UPDATE live_lot_rounds SET status = 'closed', closed_at = COALESCE(closed_at, UTC_TIMESTAMP()), outcome = ?, updated_by = ? WHERE id = ?",
      [action === "confirm" ? "sold" : "unsold", userId, round.id]);
  }
  await db.execute("UPDATE live_sessions SET state_version = state_version + 1, updated_by = ? WHERE id = ?", [userId, sessionId]);
  await db.execute("INSERT INTO live_events (session_id, lot_id, user_id, action, details, created_by) VALUES (?, ?, ?, ?, ?, ?)",
    [sessionId, lotId, userId, `bidding_${action}`, JSON.stringify({ source: item.source, item: item.id, round: roundId }), userId]);
  const state = await syncAuctionState(sessionId, db);
  return { error: null, value: state ? broadcastFromState(state) : null };
}

async function applyBid(db: PoolConnection, sessionId: number, item: ItemRef, userId: number, bid: BidInput): Promise<{ error: BidError; value?: { result: BidResult; broadcast: AuctionBroadcast | null } }> {
  // Single row lock is the serialization point for all bidding and stage changes in this session.
  const [locked] = await db.execute<RowDataPacket[]>(
    "SELECT id, auction_id, status, state_version FROM live_sessions WHERE id = ? AND deleted_at IS NULL FOR UPDATE", [sessionId]);
  const s = locked[0];
  if (!s) return { error: "moved" };
  const join = item.source === "manual"
    ? "JOIN live_manual_lots l ON l.id = s.presented_manual_id AND l.session_id = s.id AND l.deleted_at IS NULL"
    : "JOIN auction_lots l ON l.id = s.presented_lot_id AND l.auction_id = s.auction_id AND l.deleted_at IS NULL";
  const [rows] = await db.execute<RowDataPacket[]>(
    `SELECT a.created_by, a.published_at, l.starting_price, l.bid_increment,
       st.round_id, st.round_version, st.state_version, st.status, st.auction_status, st.highest_amount,
       st.highest_user_id, st.next_amount, st.bid_count, st.delivery_mode,
       r.status AS open_status, r.version AS open_version,
       q.round_id AS prior_round, q.amount AS prior_amount, q.outcome AS prior_outcome, q.reason AS prior_reason,
       u.full_name,
       EXISTS (SELECT 1 FROM live_moderators m WHERE m.auction_id = s.auction_id AND m.user_id = ? AND m.deleted_at IS NULL) AS moderator,
       EXISTS (SELECT 1 FROM live_participants p WHERE p.session_id = s.id AND p.user_id = ? AND p.blocked_at IS NOT NULL AND p.deleted_at IS NULL) AS banned
     FROM live_sessions s JOIN auctions a ON a.id = s.auction_id ${join}
     LEFT JOIN live_auction_state st ON st.session_id = s.id AND st.deleted_at IS NULL
     LEFT JOIN live_lot_rounds r ON r.id = ? AND r.session_id = s.id AND r.deleted_at IS NULL
     LEFT JOIN live_bid_requests q ON q.user_id = ? AND q.request_key = ?
     LEFT JOIN users u ON u.id = ?
     WHERE s.id = ? AND l.id = ? AND s.deleted_at IS NULL AND a.deleted_at IS NULL`,
    [userId, userId, bid.roundId, userId, bid.requestKey, userId, sessionId, item.id]);
  const lot = rows[0];
  if (!lot) return { error: "moved" };
  const auctionId = Number(s.auction_id);
  const state = lot as unknown as AuctionStateRow;

  // Idempotency is checked under the session lock, inside the transaction.
  if (lot.prior_outcome) {
    if (Number(lot.prior_round) !== bid.roundId || String(lot.prior_amount) !== String(bid.amount)) return { error: "denied" };
    if (lot.prior_outcome === "accepted") {
      return { error: null, value: { result: { error: null, ...quoteNumeric(quoteFromState(state)) }, broadcast: null } };
    }
    return { error: (lot.prior_reason as BidError) ?? "denied", value: undefined };
  }

  if (Number(lot.created_by) === userId || !lot.published_at) return { error: "denied" };
  if (state.round_id === null || Number(state.round_id) !== bid.roundId) return { error: "moved" };
  if (s.status !== "live" || state.auction_status !== "live" || state.status !== "open") return { error: "closed" };
  // bid.version is deliberately not compared: a competing bid must not refuse an amount that is still
  // high enough. The round, open status and minimum are all checked against the locked, latest state.
  if (lot.open_status !== "open") return { error: "closed" };
  if (Number(lot.open_version) !== Number(state.round_version)) return { error: "stale" };
  if (Number(state.highest_user_id) === userId || Number(lot.moderator) || Number(lot.banned)) return { error: "denied" };

  const amount = cents(bid.amount);
  const min = minimumCents(state.highest_amount, String(lot.starting_price), String(lot.bid_increment));
  if (amount < min) return { error: "low" };
  const amountStr = decimal(amount);
  const nextStr = decimal(amount + cents(String(lot.bid_increment)));
  const version = Number(state.state_version) + 1;
  const roundVersion = Number(state.round_version) + 1;
  const now = new Date();
  const [inserted] = await db.execute<ResultSetHeader>(
    `INSERT INTO live_bids (round_id, auction_id, ${column(item)}, user_id, amount, request_key, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [bid.roundId, auctionId, item.id, userId, amountStr, bid.requestKey, userId]);

  await db.execute(
    `UPDATE live_lot_rounds r JOIN live_sessions s ON s.id = r.session_id
     SET r.version = ?, r.highest_bid_id = ?, r.highest_amount = ?, r.highest_user_id = ?,
       r.bid_count = r.bid_count + 1, r.next_amount = ?, r.updated_by = ?, s.state_version = ?, s.updated_by = ?
     WHERE r.id = ?`,
    [roundVersion, inserted.insertId, amountStr, userId, nextStr, userId, version, userId, bid.roundId]);
  await db.execute(
    `INSERT INTO live_auction_state
       (session_id, auction_id, state_version, round_id, round_version, status, auction_status,
        current_lot_source, current_lot_id, highest_bid_id, highest_amount, highest_user_id,
        bid_count, next_amount, winner_user_id, delivery_mode, created_by)
     VALUES (?, ?, ?, ?, ?, 'open', ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)
     ON DUPLICATE KEY UPDATE
       state_version = VALUES(state_version), round_version = VALUES(round_version),
       status = VALUES(status), auction_status = VALUES(auction_status),
       current_lot_source = VALUES(current_lot_source), current_lot_id = VALUES(current_lot_id),
       highest_bid_id = VALUES(highest_bid_id), highest_amount = VALUES(highest_amount),
       highest_user_id = VALUES(highest_user_id), bid_count = VALUES(bid_count),
       next_amount = VALUES(next_amount), winner_user_id = VALUES(winner_user_id),
       updated_by = VALUES(updated_by)`,
    [sessionId, auctionId, version, bid.roundId, roundVersion, String(s.status), item.source, item.id,
      inserted.insertId, amountStr, userId, Number(state.bid_count) + 1, nextStr, state.delivery_mode, userId],
  );
  await db.execute(
    `INSERT INTO live_events (session_id, lot_id, user_id, action, details, created_by) VALUES (?, ?, ?, 'bid_accepted', ?, ?)`,
    [sessionId, item.source === "lot" ? item.id : null, userId,
      JSON.stringify({ source: item.source, item: item.id, round: bid.roundId, amount: amountStr, key: bid.requestKey, version }), userId]);
  await db.execute(
    `INSERT INTO live_bid_requests
       (session_id, auction_id, round_id, user_id, request_key, amount, outcome, highest_amount, next_amount, response_version, created_by)
     VALUES (?, ?, ?, ?, ?, ?, 'accepted', ?, ?, ?, ?)`,
    [sessionId, auctionId, bid.roundId, userId, bid.requestKey, amountStr, amountStr, nextStr, version, userId]);

  const name = String(lot.full_name ?? "Bidder");
  const quote = { highest: amountStr, next: nextStr, version, roundId: bid.roundId };
  const broadcast: AuctionBroadcast = {
    type: "bid", sessionId, version, roundId: bid.roundId, roundVersion,
    status: "open", auctionStatus: String(s.status),
    currentLot: `${item.source}:${item.id}`,
    highest: amountStr, next: nextStr, highestUserId: userId, name,
    at: now.toISOString(), count: Number(state.bid_count) + 1,
    winnerUserId: null, deliveryMode: state.delivery_mode, serverTime: now.toISOString(),
  };
  return { error: null, value: { result: { error: null, ...quoteNumeric(quote) }, broadcast } };
}
