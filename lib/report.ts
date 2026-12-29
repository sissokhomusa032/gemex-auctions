import "server-only";
import type { RowDataPacket } from "mysql2/promise";
import { getPool } from "./db";

// One row per person per live session. Any record of them counts: a LiveKit visit, a page heartbeat, a join or a bid.
// Time comes from LiveKit visits when there are any, otherwise from the first to the last record.
export async function attendance(userId: number) {
  const [rows] = await getPool().execute<RowDataPacket[]>(
    `SELECT p.session_id, p.user_id, u.full_name, a.title, s.started_at, MIN(p.joined) AS joined, MAX(p.seen) AS seen,
       COALESCE(SUM(p.timed), GREATEST(0, TIMESTAMPDIFF(SECOND, MIN(p.joined), MAX(p.seen)))) AS seconds
     FROM (
       SELECT v.session_id, v.user_id, v.joined_at AS joined, COALESCE(v.left_at, s.ended_at, UTC_TIMESTAMP()) AS seen,
         GREATEST(0, TIMESTAMPDIFF(SECOND, v.joined_at, COALESCE(v.left_at, s.ended_at, UTC_TIMESTAMP()))) AS timed
       FROM live_visits v JOIN live_sessions s ON s.id = v.session_id WHERE v.role = 'viewer' AND v.deleted_at IS NULL
       UNION ALL
       SELECT h.session_id, h.user_id, GREATEST(h.created_at, s.started_at), LEAST(h.last_seen_at, COALESCE(s.ended_at, h.last_seen_at)), NULL
       FROM live_viewer_heartbeats h JOIN live_sessions s ON s.id = h.session_id
       WHERE h.deleted_at IS NULL AND h.last_seen_at >= s.started_at AND h.created_at <= COALESCE(s.ended_at, UTC_TIMESTAMP())
       UNION ALL
       SELECT j.session_id, j.user_id, GREATEST(j.joined_at, s.started_at), GREATEST(j.joined_at, s.started_at), NULL
       FROM live_participants j JOIN live_sessions s ON s.id = j.session_id
       WHERE j.deleted_at IS NULL AND j.joined_at <= COALESCE(s.ended_at, UTC_TIMESTAMP())
       UNION ALL
       SELECT r.session_id, b.user_id, b.created_at, b.created_at, NULL
       FROM live_bids b JOIN live_lot_rounds r ON r.id = b.round_id WHERE b.deleted_at IS NULL AND r.deleted_at IS NULL
     ) p
     JOIN live_sessions s ON s.id = p.session_id JOIN auctions a ON a.id = s.auction_id JOIN users u ON u.id = p.user_id
     WHERE a.created_by = ? AND p.user_id <> a.created_by AND s.started_at IS NOT NULL AND s.deleted_at IS NULL AND a.deleted_at IS NULL
     GROUP BY p.session_id, p.user_id, u.full_name, a.title, s.started_at
     ORDER BY p.session_id DESC, joined`, [userId]);
  return rows.map((r) => ({
    sessionId: Number(r.session_id), userId: Number(r.user_id), name: String(r.full_name), title: String(r.title),
    start: r.started_at as Date | null, joined: r.joined as Date, seen: r.seen as Date, seconds: Number(r.seconds),
  }));
}

// Every item of one auction (catalogue and added during a live session) with its bids, highest first.
// The caller must check that the user owns this auction.
export async function auctionItems(auctionId: number) {
  const q = async (sql: string, values = [auctionId]) => (await getPool().execute<RowDataPacket[]>(sql, values))[0];
  const [items, rounds, bids, winners] = await Promise.all([
    q(`SELECT 'lot' AS source, id, name FROM auction_lots WHERE auction_id = ? AND deleted_at IS NULL
       UNION ALL SELECT 'manual', id, lot_number FROM live_manual_lots WHERE auction_id = ? AND deleted_at IS NULL`, [auctionId, auctionId]),
    q(`SELECT IF(manual_lot_id IS NULL, 'lot', 'manual') AS source, COALESCE(manual_lot_id, lot_id) AS item, status, outcome
       FROM live_lot_rounds WHERE auction_id = ? AND deleted_at IS NULL ORDER BY id`),
    q(`SELECT IF(b.manual_lot_id IS NULL, 'lot', 'manual') AS source, COALESCE(b.manual_lot_id, b.lot_id) AS item, b.amount, b.created_at, u.full_name
       FROM live_bids b JOIN users u ON u.id = b.user_id WHERE b.auction_id = ? AND b.deleted_at IS NULL ORDER BY b.amount DESC, b.id`),
    q(`SELECT IF(w.manual_lot_id IS NULL, 'lot', 'manual') AS source, COALESCE(w.manual_lot_id, w.lot_id) AS item, w.amount, u.full_name
       FROM live_lot_results w JOIN users u ON u.id = w.winner_user_id WHERE w.auction_id = ? AND w.deleted_at IS NULL`),
  ]);
  const of = (rows: RowDataPacket[], source: string, id: number) => rows.filter((r) => r.source === source && Number(r.item) === id);
  return items.map((i) => {
    const source = String(i.source), id = Number(i.id);
    const round = of(rounds, source, id).at(-1);
    const winner = of(winners, source, id)[0];
    return {
      key: `${source}-${id}`, name: String(i.name), added: source === "manual",
      result: !round ? "waiting" : round.status === "open" ? "open" : String(round.outcome ?? "closed"),
      winner: winner ? { name: String(winner.full_name), amount: String(winner.amount) } : null,
      bids: of(bids, source, id).map((b) => ({ name: String(b.full_name), amount: String(b.amount), at: b.created_at as Date })),
    };
  });
}

// The auctioneer's own broadcasts, newest first.
export async function reportSessions(userId: number) {
  const [rows] = await getPool().execute<RowDataPacket[]>(
    `SELECT s.id, s.status, s.started_at, s.auction_id, a.title,
       TIMESTAMPDIFF(SECOND, s.started_at, COALESCE(s.ended_at, UTC_TIMESTAMP())) AS seconds,
       (SELECT COUNT(*) FROM live_bids b JOIN live_lot_rounds r ON r.id = b.round_id
         WHERE r.session_id = s.id AND r.deleted_at IS NULL AND b.deleted_at IS NULL) AS bids,
       (SELECT COUNT(*) FROM live_lot_rounds r WHERE r.session_id = s.id AND r.outcome = 'sold' AND r.deleted_at IS NULL) AS sold,
       (SELECT SUM(w.amount) FROM live_lot_results w JOIN live_lot_rounds r ON r.id = w.round_id
         WHERE r.session_id = s.id AND r.deleted_at IS NULL) AS sales
     FROM live_sessions s JOIN auctions a ON a.id = s.auction_id
     WHERE a.created_by = ? AND s.deleted_at IS NULL AND a.deleted_at IS NULL ORDER BY s.id DESC LIMIT 200`, [userId]);
  return rows.map((r) => ({
    id: Number(r.id), auctionId: Number(r.auction_id), status: String(r.status), start: r.started_at as Date | null, title: String(r.title),
    seconds: Number(r.seconds ?? 0), bids: Number(r.bids), sold: Number(r.sold), sales: String(r.sales ?? "0"),
  }));
}

// The caller must check that the user owns this session.
export async function sessionReport(id: number) {
  const q = async (sql: string) => (await getPool().execute<RowDataPacket[]>(sql, [id]))[0];
  const [session] = await q(`SELECT s.started_at, s.ended_at, a.starts_at FROM live_sessions s JOIN auctions a ON a.id = s.auction_id WHERE s.id = ?`);
  const events = await q(`SELECT e.id, e.action, e.details, e.created_at, u.full_name, COALESCE(l.name, '') AS lot
    FROM live_events e LEFT JOIN users u ON u.id = e.user_id LEFT JOIN auction_lots l ON l.id = e.lot_id
    WHERE e.session_id = ? AND e.deleted_at IS NULL ORDER BY e.created_at, e.id`);
  const visits = await q(`SELECT v.id, v.user_id, u.full_name, v.joined_at, v.left_at FROM live_visits v JOIN users u ON u.id = v.user_id
    WHERE v.session_id = ? AND v.role = 'viewer' AND v.deleted_at IS NULL ORDER BY v.joined_at`);
  const rounds = await q(`SELECT r.id, COALESCE(l.name, m.lot_number) AS lot, r.opened_at, r.closed_at, r.outcome, w.amount, u.full_name AS winner,
      (SELECT COUNT(*) FROM live_bids b WHERE b.round_id = r.id AND b.deleted_at IS NULL) AS bids
    FROM live_lot_rounds r LEFT JOIN auction_lots l ON l.id = r.lot_id LEFT JOIN live_manual_lots m ON m.id = r.manual_lot_id
    LEFT JOIN live_lot_results w ON w.round_id = r.id LEFT JOIN users u ON u.id = w.winner_user_id
    WHERE r.session_id = ? AND r.deleted_at IS NULL ORDER BY r.id`);

  // Every accepted bid, in the order it was placed.
  const bids = await q(`SELECT b.id, b.round_id, b.amount, b.created_at, u.full_name, COALESCE(l.name, m.lot_number) AS lot
    FROM live_bids b JOIN live_lot_rounds r ON r.id = b.round_id JOIN users u ON u.id = b.user_id
    LEFT JOIN auction_lots l ON l.id = b.lot_id LEFT JOIN live_manual_lots m ON m.id = b.manual_lot_id
    WHERE r.session_id = ? AND r.deleted_at IS NULL AND b.deleted_at IS NULL ORDER BY b.id`);

  // Manual lots have no auction lot to join, so their number comes from the event itself.
  const manual = await q(`SELECT id, lot_number FROM live_manual_lots WHERE session_id = ?`);
  const numbers = new Map(manual.map((m) => [Number(m.id), String(m.lot_number)]));
  for (const e of events) {
    if (e.lot || !e.details) continue;
    if (e.action === "manual_presented") { e.lot = String(e.details); continue; }
    try {
      const d = JSON.parse(String(e.details)) as { source?: string; item?: number };
      if (d.source === "manual") e.lot = numbers.get(Number(d.item)) ?? "";
    } catch {}
  }

  const start = session.started_at as Date | null;
  const end = (session.ended_at as Date | null) ?? new Date();
  const seconds = (from: Date, to: Date) => Math.max(0, Math.round((to.getTime() - from.getTime()) / 1000));

  let paused = 0, pauses = 0, resumes = 0;
  let since: Date | null = null;
  for (const e of events) {
    if (e.action === "session_paused") { pauses++; since ??= e.created_at; }
    // Older broadcasts recorded a resume as "session_started".
    else if (since && ["session_resumed", "session_started"].includes(e.action)) { resumes++; paused += seconds(since, e.created_at); since = null; }
  }
  if (since) paused += seconds(since, end);
  const total = start ? seconds(start, end) : 0;

  const stays = visits.map((v) => ({
    id: Number(v.id), userId: Number(v.user_id), name: String(v.full_name), joined: v.joined_at as Date, left: v.left_at as Date | null,
    seconds: seconds(v.joined_at, v.left_at ?? end),
  }));
  // Walk through joins and leaves in time order. A leave at the same second counts first.
  let now = 0, peak = 0;
  stays.flatMap((s) => [[s.joined.getTime(), 1], [(s.left ?? end).getTime(), -1]])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1])
    .forEach(([, step]) => { now += step; peak = Math.max(peak, now); });
  const unique = new Set(stays.map((s) => s.userId)).size;
  const count = (...actions: string[]) => events.filter((e) => actions.includes(e.action)).length;
  // A lot stays on screen until the next one is presented, or the session ends.
  const shown = events.filter((e) => e.action === "lot_presented" || e.action === "manual_presented");
  const presentations = shown.map((e, i) => {
    const from = e.created_at as Date;
    const to = (shown[i + 1]?.created_at as Date | undefined) ?? end;
    return { id: Number(e.id), lot: String(e.lot ?? ""), from, seconds: seconds(from, to) };
  });

  return {
    scheduled: session.starts_at as Date, start, ended: session.ended_at as Date | null,
    total, paused, active: total - paused, pauses, resumes,
    unique, visitCount: stays.length, current: session.ended_at ? 0 : new Set(stays.filter((s) => !s.left).map((s) => s.userId)).size,
    peak, average: unique ? Math.round(stays.reduce((sum, s) => sum + s.seconds, 0) / unique) : 0, stays,
    presented: count("lot_presented", "manual_presented"), opened: rounds.length, closed: rounds.filter((r) => r.closed_at).length,
    accepted: rounds.reduce((sum, r) => sum + Number(r.bids), 0), rejected: count("bid_rejected"),
    sold: rounds.filter((r) => r.outcome === "sold").length, unsold: rounds.filter((r) => r.outcome === "unsold").length,
    rounds, events, bids, presentations,
  };
}
