import "server-only";
import { AccessToken, RoomServiceClient } from "livekit-server-sdk";
import type { RowDataPacket } from "mysql2/promise";
import { shared } from "./cache";
import { getPool, getReadPool } from "./db";
import { livekitConfig } from "./livekit";
import { listLots } from "./lots";
import { listLotMedia } from "./media";

// Every caller must have checked that the user is an admin.
// Monitoring is read-only: it never changes session, round, bid or participant rows.
const iso = (v: Date | string | null) => (v ? new Date(v).toISOString() : null);
const recent = "UTC_TIMESTAMP() - INTERVAL 20 SECOND";

const from = `FROM live_sessions s
  JOIN auctions a ON a.id = s.auction_id
  JOIN users o ON o.id = a.created_by
  LEFT JOIN live_auction_state st ON st.session_id = s.id AND st.deleted_at IS NULL
  LEFT JOIN live_manual_lots m ON m.id = s.presented_manual_id AND m.deleted_at IS NULL
  LEFT JOIN auction_lots l ON l.id = s.presented_lot_id AND l.deleted_at IS NULL`;
const active = "WHERE s.deleted_at IS NULL AND a.deleted_at IS NULL";

const readRows = async (sql: string, values: (string | number)[] = []) =>
  (await getReadPool().execute<RowDataPacket[]>(sql, values))[0];

// Once per admin and session, so reconnects and refreshes do not flood the audit log.
async function auditOnce(sessionId: number, userId: number, action: string) {
  await getPool().execute(
    `INSERT INTO live_events (session_id, user_id, action, created_by)
     SELECT ?, ?, ?, ?
     WHERE NOT EXISTS (SELECT 1 FROM live_events WHERE session_id = ? AND user_id = ? AND action = ? AND deleted_at IS NULL)`,
    [sessionId, userId, action, userId, sessionId, userId, action],
  ).catch((error) => console.error("Admin audit failed:", (error as { code?: string }).code));
}

export const logAdminJoin = (sessionId: number, userId: number) => auditOnce(sessionId, userId, "admin_join_live");

// Viewers LiveKit reports in the room. Monitor tokens and the auctioneer use other identities.
async function roomViewers(room: string): Promise<number[]> {
  const config = livekitConfig();
  if (!config) return [];
  return shared(`admin-room-viewers:${room}`, async () => {
    const rooms = new RoomServiceClient(config.url.replace(/^ws/, "http"), config.apiKey, config.apiSecret);
    const people = await rooms.listParticipants(room);
    return people.flatMap((p) => {
      const match = /^viewer-(\d+)$/.exec(p.identity);
      return match ? [Number(match[1])] : [];
    });
  }, 5000).catch((error) => {
    console.error("Reading LiveKit viewers failed:", (error as { code?: string }).code ?? (error as Error).message);
    return [];
  });
}

// Who is connected now: in the LiveKit room, or sending page heartbeats (which covers HLS viewers).
// participant rows are not used, because a closed tab never marks them as left.
async function presence(sessions: { id: number; room: string }[]) {
  const found = new Map(sessions.map((s) => [s.id, new Set<number>()]));
  if (!sessions.length) return found;
  const marks = sessions.map(() => "?").join(",");
  const ids = sessions.map((s) => s.id);
  const [beats, blocked, inRooms] = await Promise.all([
    readRows(`SELECT session_id, user_id FROM live_viewer_heartbeats
      WHERE session_id IN (${marks}) AND deleted_at IS NULL AND last_seen_at > ${recent}`, ids),
    readRows(`SELECT session_id, user_id FROM live_participants
      WHERE session_id IN (${marks}) AND deleted_at IS NULL AND blocked_at IS NOT NULL`, ids),
    Promise.all(sessions.map((s) => roomViewers(s.room))),
  ]);
  for (const b of beats) found.get(Number(b.session_id))?.add(Number(b.user_id));
  sessions.forEach((s, i) => inRooms[i].forEach((userId) => found.get(s.id)?.add(userId)));
  for (const b of blocked) found.get(Number(b.session_id))?.delete(Number(b.user_id));
  return found;
}

export type OngoingList = {
  totals: { total: number; live: number; paused: number; viewers: number };
  rows: {
    id: number; auction_id: number; status: string; started_at: string | null; state_version: number;
    title: string; location: string; auctioneer: string; highest_amount: string | null;
    bid_count: number; viewers: number; lot: string | null; manual: boolean;
  }[];
  total: number;
  pages: number;
  page: number;
  size: number;
};

// All ongoing broadcasts across every auctioneer, never filtered by who created them.
export async function ongoingSessions(q: string, status: string, page: number, size = 20): Promise<OngoingList> {
  const conditions = ["s.status IN ('live','paused')"];
  const values: (string | number)[] = [];
  if (status === "live" || status === "paused") {
    conditions.push("s.status = ?");
    values.push(status);
  }
  if (q) {
    conditions.push("(a.title LIKE ? OR o.full_name LIKE ? OR a.location LIKE ?)");
    values.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  const where = conditions.join(" AND ");
  const key = `admin-live-list:${q}:${status}:${page}:${size}`;
  return shared(key, async () => {
    const [ongoing, [found], rows] = await Promise.all([
      readRows(`SELECT s.id, s.status, s.room_name ${from} ${active} AND s.status IN ('live','paused')`),
      readRows(`SELECT COUNT(*) AS n ${from} ${active} AND ${where}`, values),
      readRows(`SELECT s.id, s.auction_id, s.status, s.started_at, COALESCE(st.state_version, s.state_version) AS state_version,
        a.title, a.location, o.full_name AS auctioneer, st.highest_amount, st.bid_count,
        m.lot_number AS manual_number, l.name AS lot_name, s.presented_manual_id
        ${from} ${active} AND ${where}
        ORDER BY s.started_at DESC, s.id DESC LIMIT ${size} OFFSET ${(page - 1) * size}`, values),
    ]);
    const connected = await presence(ongoing.map((s) => ({ id: Number(s.id), room: String(s.room_name) })));
    return {
      totals: {
        total: ongoing.length,
        live: ongoing.filter((s) => s.status === "live").length,
        paused: ongoing.filter((s) => s.status === "paused").length,
        viewers: [...connected.values()].reduce((sum, people) => sum + people.size, 0),
      },
      rows: rows.map((r) => ({
        id: Number(r.id), auction_id: Number(r.auction_id), status: String(r.status),
        started_at: iso(r.started_at as Date | null), state_version: Number(r.state_version ?? 0),
        title: String(r.title), location: String(r.location), auctioneer: String(r.auctioneer),
        highest_amount: r.highest_amount === null || r.highest_amount === undefined ? null : String(r.highest_amount),
        bid_count: Number(r.bid_count ?? 0), viewers: connected.get(Number(r.id))?.size ?? 0,
        manual: r.presented_manual_id !== null,
        lot: r.presented_manual_id
          ? (r.manual_number ? `Manual lot ${r.manual_number}` : "Manual live lot")
          : (r.lot_name ? String(r.lot_name) : null),
      })),
      total: Number(found.n ?? 0),
      pages: Math.max(1, Math.ceil(Number(found.n ?? 0) / size)),
      page, size,
    };
  }, 1200);
}

// Pause intervals are recorded in live_events, matching the viewer's live duration.
async function pauseMarks(sessionId: number) {
  const rows = await readRows(
    `SELECT action, created_at FROM live_events
     WHERE session_id = ? AND action IN ('session_paused','session_resumed','session_started') AND deleted_at IS NULL
     ORDER BY created_at, id`, [sessionId]);
  let pausedSeconds = 0;
  let pausedAt: Date | null = null;
  for (const m of rows) {
    if (m.action === "session_paused") pausedAt ??= m.created_at as Date;
    else if (pausedAt) {
      pausedSeconds += Math.max(0, Math.round(((m.created_at as Date).getTime() - pausedAt.getTime()) / 1000));
      pausedAt = null;
    }
  }
  return { pausedSeconds, pausedAt: iso(pausedAt) };
}

async function loadMonitorState(sessionId: number, lang: string) {
  const [s] = await readRows(
    `SELECT s.id, s.auction_id, s.status, s.room_name, s.started_at, s.ended_at, s.state_version,
      s.presented_lot_id, s.presented_manual_id, a.title, a.description, a.location,
      o.full_name AS auctioneer, o.email, o.phone
     ${from} ${active} AND s.id = ?`, [sessionId]);
  if (!s) return null;

  const ongoing = s.status === "live" || s.status === "paused";
  const connected = ongoing
    ? (await presence([{ id: sessionId, room: String(s.room_name) }])).get(sessionId)!
    : new Set<number>();

  const [lots, manual, rounds, bids, people, winners, marks, media] = await Promise.all([
    listLots(Number(s.auction_id), lang),
    readRows("SELECT id, lot_number, starting_price, bid_increment FROM live_manual_lots WHERE session_id = ? AND deleted_at IS NULL ORDER BY id", [sessionId]),
    // One row per round with the bidder who currently leads it.
    readRows(`SELECT r.id, r.lot_id, r.manual_lot_id, r.status, r.outcome, r.bid_count,
        r.highest_amount, r.next_amount, r.highest_user_id, u.full_name AS leader
      FROM live_lot_rounds r LEFT JOIN users u ON u.id = r.highest_user_id
      WHERE r.session_id = ? AND r.deleted_at IS NULL ORDER BY r.id`, [sessionId]),
    // live_bids contains only successfully accepted bids.
    readRows(`SELECT b.id, b.round_id, b.amount, b.created_at, u.full_name
      FROM live_bids b JOIN live_lot_rounds r ON r.id = b.round_id JOIN users u ON u.id = b.user_id
      WHERE r.session_id = ? AND b.deleted_at IS NULL ORDER BY b.id DESC LIMIT 200`, [sessionId]),
    // Everyone who joined the video or opened the page while signed in.
    readRows(`SELECT u.id AS user_id, u.full_name AS name, COALESCE(p.role, 'viewer') AS role,
        COALESCE(p.joined_at, h.created_at) AS joined_at, p.left_at, p.blocked_at, u.email, u.phone,
        (SELECT COUNT(*) FROM live_bids b JOIN live_lot_rounds r ON r.id = b.round_id
          WHERE r.session_id = ? AND b.user_id = u.id AND b.deleted_at IS NULL) AS bids
      FROM (SELECT user_id FROM live_participants WHERE session_id = ? AND deleted_at IS NULL
        UNION SELECT user_id FROM live_viewer_heartbeats WHERE session_id = ? AND deleted_at IS NULL) x
      JOIN users u ON u.id = x.user_id
      LEFT JOIN live_participants p ON p.session_id = ? AND p.user_id = u.id AND p.deleted_at IS NULL
      LEFT JOIN live_viewer_heartbeats h ON h.session_id = ? AND h.user_id = u.id AND h.deleted_at IS NULL
      ORDER BY u.full_name LIMIT 500`, [sessionId, sessionId, sessionId, sessionId, sessionId]),
    // A result row exists only after the host confirmed the winner server-side.
    readRows(`SELECT w.id, w.round_id, w.amount, w.confirmed_at, u.full_name, f.status
      FROM live_lot_results w
      JOIN live_lot_rounds r ON r.id = w.round_id
      JOIN users u ON u.id = w.winner_user_id
      LEFT JOIN winner_followups f ON f.result_id = w.id AND f.deleted_at IS NULL
      WHERE r.session_id = ? AND w.deleted_at IS NULL ORDER BY w.id DESC`, [sessionId]),
    pauseMarks(sessionId),
    s.presented_lot_id ? listLotMedia(Number(s.presented_lot_id)) : Promise.resolve([]),
  ]);

  const key = (r: RowDataPacket) => (r.manual_lot_id ? `m${r.manual_lot_id}` : `l${r.lot_id}`);
  const latest = new Map(rounds.map((r) => [key(r), r]));
  const current = s.presented_manual_id ? `m${s.presented_manual_id}` : s.presented_lot_id ? `l${s.presented_lot_id}` : null;
  const items = [
    ...lots.map((l, i) => ({
      key: `l${l.id}`, source: "lot" as const, id: l.id, number: String(i + 1).padStart(3, "0"),
      name: l.name, description: l.description, specifications: l.specifications,
      start: String(l.startingPrice), step: String(l.bidIncrement), media: [] as { id: number; mime: string }[],
    })),
    ...manual.map((m) => ({
      key: `m${m.id}`, source: "manual" as const, id: Number(m.id), number: String(m.lot_number),
      name: `Manual lot ${m.lot_number}`, description: "", specifications: "",
      start: String(m.starting_price), step: String(m.bid_increment), media: [] as { id: number; mime: string }[],
    })),
  ].map((item) => {
    const round = latest.get(item.key);
    const isCurrent = item.key === current;
    const progress = round?.outcome ? (round.outcome === "sold" ? "Sold" : "Unsold")
      : round?.status === "open" ? "Bidding open" : round ? "Bidding closed" : isCurrent ? "Presenting" : "Not yet presented";
    return {
      ...item,
      media: isCurrent && item.source === "lot" ? media.map((m) => ({ id: m.id, mime: m.mime })) : item.media,
      isCurrent, progress,
    };
  });
  const lot = items.find((i) => i.isCurrent) ?? null;
  const round = lot ? latest.get(lot.key) : undefined;
  const label = new Map(rounds.map((r) => [Number(r.id), items.find((i) => i.key === key(r))?.number ?? "—"]));

  return {
    version: Number(s.state_version ?? 0),
    session: {
      id: sessionId, auctionId: Number(s.auction_id), status: String(s.status), title: String(s.title),
      description: String(s.description ?? ""), location: String(s.location),
      auctioneer: String(s.auctioneer), contact: [s.email, s.phone].filter(Boolean).join(" · "),
      startedAt: iso(s.started_at as Date | null), endedAt: iso(s.ended_at as Date | null),
      viewers: connected.size, pausedSeconds: marks.pausedSeconds, pausedAt: marks.pausedAt,
    },
    lot: lot ? {
      key: lot.key, source: lot.source, id: lot.id, number: lot.number, name: lot.name,
      description: lot.description, specifications: lot.specifications, media: lot.media,
      start: lot.start, step: lot.step, progress: lot.progress,
    } : null,
    bidding: {
      state: !round ? "none" : round.status === "open" ? "open" : round.outcome ? String(round.outcome) : "closed",
      open: round?.status === "open",
      count: Number(round?.bid_count ?? 0),
      highest: round?.highest_amount === null || round?.highest_amount === undefined ? null : String(round.highest_amount),
      next: round?.next_amount !== null && round?.next_amount !== undefined ? String(round.next_amount) : lot?.start ?? null,
      leader: String(round?.leader ?? ""),
    },
    items: items.map((i) => ({
      number: i.number, name: i.name, start: i.start, step: i.step, progress: i.progress, isCurrent: i.isCurrent,
    })),
    bids: bids.map((b) => ({
      id: Number(b.id), lot: label.get(Number(b.round_id)) ?? "—", name: String(b.full_name),
      amount: String(b.amount), at: iso(b.created_at as Date), status: "Accepted",
    })),
    people: people.map((p) => ({
      id: Number(p.user_id), name: String(p.name), role: String(p.role),
      contact: [p.email, p.phone].filter(Boolean).join(" · "),
      joinedAt: iso(p.joined_at as Date | null), leftAt: iso(p.left_at as Date | null),
      status: p.blocked_at ? "Blocked" : connected.has(Number(p.user_id)) ? "Connected" : p.left_at ? "Left" : "Away",
      bids: Number(p.bids),
    })).sort((a, b) => Number(b.status === "Connected") - Number(a.status === "Connected")),
    winners: winners.map((w) => ({
      id: Number(w.id), lot: label.get(Number(w.round_id)) ?? "—", name: String(w.full_name),
      amount: String(w.amount), confirmedAt: iso(w.confirmed_at as Date),
      status: String(w.status ?? "waiting"),
    })),
  };
}

export type MonitorState = NonNullable<Awaited<ReturnType<typeof loadMonitorState>>>;

// Shared briefly across polling admins so dashboard load follows server instances, not viewers.
export async function monitorState(sessionId: number, lang: string): Promise<MonitorState | null> {
  if (!Number.isSafeInteger(sessionId) || sessionId <= 0) return null;
  return shared(`admin-monitor:${sessionId}:${lang}`, () => loadMonitorState(sessionId, lang), 700);
}

export async function monitorAccess(sessionId: number, admin: { id: number }) {
  const state = await monitorState(sessionId, "en");
  if (!state) return false;
  await auditOnce(sessionId, admin.id, "admin_monitor_open");
  return true;
}

// Hidden, watch-only token: not counted as a viewer and unable to publish or control the room.
export async function monitorToken(sessionId: number, admin: { id: number; name: string }) {
  const config = livekitConfig();
  if (!config) return null;
  const [s] = await readRows(
    "SELECT room_name FROM live_sessions WHERE id = ? AND status IN ('live','paused') AND deleted_at IS NULL", [sessionId]);
  if (!s) return null;
  // Do not create a room here. Only join one that LiveKit already has.
  const rooms = new RoomServiceClient(config.url.replace(/^ws/, "http"), config.apiKey, config.apiSecret);
  try {
    const found = await rooms.listRooms([String(s.room_name)]);
    if (!found.length) return null;
  } catch {
    return null;
  }
  const token = new AccessToken(config.apiKey, config.apiSecret, {
    identity: `monitor-${admin.id}`, name: admin.name, ttl: "2h",
  });
  token.addGrant({
    roomJoin: true, room: String(s.room_name),
    canPublish: false, canPublishData: false, canSubscribe: true, hidden: true,
  });
  await auditOnce(sessionId, admin.id, "admin_monitor_view");
  return { url: config.url, token: await token.toJwt() };
}
