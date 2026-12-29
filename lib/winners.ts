import "server-only";
import { randomBytes } from "node:crypto";
import type { RowDataPacket } from "mysql2/promise";
import { getPool } from "./db";
import { appUrl, linkToken, tokenId, validToken } from "./links";
import { listLots } from "./lots";
import { listLotMedia } from "./media";

export type Win = {
  resultId: number; auctionId: number; winnerName: string; winnerEmail: string; lang: string; title: string; startsAt: Date;
  lotNumber: string; item: string; description: string; images: number[]; amount: string;
  payment: string; collection: string; contact: string;
};

// Everything about one confirmed win. Instructions are only what the auctioneer typed.
export async function loadWin(resultId: number, lang?: string): Promise<Win | null> {
  const [rows] = await getPool().execute<RowDataPacket[]>(
    `SELECT w.id, w.auction_id, w.lot_id, w.manual_lot_id, w.amount, u.full_name, u.email, a.title, a.starts_at,
       l.name AS lot_name, l.description, m.lot_number, d.payment, d.collection, d.contact,
       o.full_name AS owner_name, o.phone AS owner_phone, o.email AS owner_email,
       (SELECT n.lang FROM notifications n WHERE n.user_id = w.winner_user_id AND n.auction_id = w.auction_id LIMIT 1) AS lang
     FROM live_lot_results w
     JOIN auctions a ON a.id = w.auction_id AND a.deleted_at IS NULL
     JOIN users u ON u.id = w.winner_user_id
     JOIN users o ON o.id = a.created_by
     LEFT JOIN auction_lots l ON l.id = w.lot_id AND w.manual_lot_id IS NULL
     LEFT JOIN live_manual_lots m ON m.id = w.manual_lot_id
     LEFT JOIN auction_email_details d ON d.auction_id = w.auction_id AND d.deleted_at IS NULL
     WHERE w.id = ? AND w.deleted_at IS NULL`, [resultId]);
  const r = rows[0];
  if (!r) return null;
  const language = lang ?? String(r.lang ?? "en");
  let lotNumber = String(r.lot_number ?? "—");
  let images: number[] = [];
  if (!r.manual_lot_id && r.lot_id) {
    const index = (await listLots(Number(r.auction_id), language)).findIndex((lot) => lot.id === Number(r.lot_id));
    if (index >= 0) lotNumber = String(index + 1).padStart(3, "0");
    images = (await listLotMedia(Number(r.lot_id))).filter((x) => x.mime.startsWith("image/")).slice(0, 3).map((x) => x.id);
  }
  return {
    resultId, auctionId: Number(r.auction_id), winnerName: String(r.full_name), winnerEmail: String(r.email), lang: language,
    title: String(r.title), startsAt: r.starts_at as Date, lotNumber, item: String(r.lot_name ?? r.lot_number ?? "—"),
    description: String(r.description ?? ""), images, amount: String(r.amount),
    payment: String(r.payment ?? ""), collection: String(r.collection ?? ""),
    contact: String(r.contact ?? "") || [r.owner_name, r.owner_phone, r.owner_email].filter(Boolean).join(" · "),
  };
}

// The secure link for a win. It lasts 90 days and stops working if its row is soft-deleted.
export async function winnerLink(resultId: number, lang: string) {
  const pool = getPool();
  await pool.execute(
    `INSERT IGNORE INTO winner_links (result_id, nonce, expires_at) VALUES (?, ?, UTC_TIMESTAMP() + INTERVAL 90 DAY)`,
    [resultId, randomBytes(16).toString("hex")]);
  const [rows] = await pool.execute<RowDataPacket[]>("SELECT id, nonce FROM winner_links WHERE result_id = ?", [resultId]);
  return `${appUrl()}/${lang}/wins/${linkToken("win", Number(rows[0].id), String(rows[0].nonce))}`;
}

export async function winByToken(token: string, lang: string) {
  const id = tokenId(token);
  if (id === null) return null;
  const [rows] = await getPool().execute<RowDataPacket[]>(
    "SELECT result_id, nonce FROM winner_links WHERE id = ? AND deleted_at IS NULL AND expires_at > UTC_TIMESTAMP()", [id]);
  if (!rows[0] || !validToken("win", token, String(rows[0].nonce))) return null;
  return loadWin(Number(rows[0].result_id), lang);
}
