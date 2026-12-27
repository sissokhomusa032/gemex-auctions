import "server-only";
import type { RowDataPacket } from "mysql2/promise";
import { getPool } from "./db";

const own = "created_by = ? AND deleted_at IS NULL";

export async function getOverview(userId: number) {
  const pool = getPool();
  const query = async (sql: string) => (await pool.execute<RowDataPacket[]>(sql, [userId]))[0];
  const [counts, lots, months, schedule, recent] = await Promise.all([
    query(`SELECT COUNT(*) AS total,
      COALESCE(SUM(published_at IS NULL), 0) AS draft,
      COALESCE(SUM(published_at IS NOT NULL AND starts_at > UTC_TIMESTAMP()), 0) AS upcoming,
      COALESCE(SUM(published_at IS NOT NULL AND starts_at <= UTC_TIMESTAMP()), 0) AS past
      FROM auctions WHERE ${own}`),
    query(`SELECT COUNT(*) AS total FROM auction_lots l JOIN auctions a ON a.id = l.auction_id
      WHERE a.created_by = ? AND a.deleted_at IS NULL AND l.deleted_at IS NULL`),
    query(`SELECT DATE_FORMAT(starts_at + INTERVAL 3 HOUR, '%Y-%m') AS month, COUNT(*) AS total
      FROM auctions WHERE ${own} GROUP BY month ORDER BY month DESC LIMIT 6`),
    query(`SELECT id, title, starts_at FROM auctions WHERE ${own} AND published_at IS NOT NULL
      AND starts_at > UTC_TIMESTAMP() ORDER BY starts_at LIMIT 5`),
    query(`SELECT id, title, starts_at FROM auctions WHERE ${own} ORDER BY id DESC LIMIT 5`),
  ]);
  const item = (r: RowDataPacket) => ({ id: Number(r.id), title: String(r.title), startsAt: r.starts_at as Date });
  return {
    total: Number(counts[0].total), draft: Number(counts[0].draft),
    upcoming: Number(counts[0].upcoming), past: Number(counts[0].past),
    lots: Number(lots[0].total),
    months: months.map((r) => ({ label: String(r.month), value: Number(r.total) })).reverse(),
    schedule: schedule.map(item),
    recent: recent.map(item),
  };
}

export async function countStartingSoon(userId: number) {
  const [rows] = await getPool().execute<RowDataPacket[]>(
    `SELECT COUNT(*) AS total FROM auctions WHERE ${own} AND published_at IS NOT NULL
     AND starts_at > UTC_TIMESTAMP() AND starts_at <= UTC_TIMESTAMP() + INTERVAL 24 HOUR`, [userId]);
  return Number(rows[0].total);
}
