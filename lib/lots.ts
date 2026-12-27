import "server-only";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { getPool } from "./db";
import { isLocale } from "./i18n";

export type LotInput = {
  name: string; categoryId: number; description: string; specifications: string; startingPrice: number; bidIncrement: number;
};
export type Lot = LotInput & { id: number; category: string; imageId: number | null };
export type Category = { id: number; name: string };

// The column name comes from a fixed list, never from the request.
const column = (lang: string) => `name_${isLocale(lang) ? lang : "en"}`;

export async function listCategories(lang: string): Promise<Category[]> {
  const [rows] = await getPool().execute<RowDataPacket[]>(
    `SELECT id, ${column(lang)} AS name FROM auction_categories WHERE deleted_at IS NULL ORDER BY name_en = 'Other', name`);
  return rows.map((r) => ({ id: Number(r.id), name: String(r.name) }));
}

export async function categoryExists(id: number) {
  const [rows] = await getPool().execute<RowDataPacket[]>(
    "SELECT id FROM auction_categories WHERE id = ? AND deleted_at IS NULL", [id]);
  return rows.length > 0;
}

const select = (lang: string) => `SELECT l.*, c.${column(lang)} AS category,
  (SELECT m.id FROM media m WHERE m.lot_id = l.id AND m.mime LIKE 'image/%' AND m.deleted_at IS NULL
   ORDER BY m.is_primary DESC, m.position, m.id LIMIT 1) AS image_id
  FROM auction_lots l JOIN auction_categories c ON c.id = l.category_id
  WHERE l.deleted_at IS NULL AND l.auction_id = ?`;

const toLot = (r: RowDataPacket): Lot => ({
  id: Number(r.id), name: r.name, categoryId: Number(r.category_id), category: r.category,
  description: r.description, specifications: r.specifications,
  startingPrice: Number(r.starting_price), bidIncrement: Number(r.bid_increment),
  imageId: r.image_id ? Number(r.image_id) : null,
});

// Callers must check that the user may see the auction.
export async function listLots(auctionId: number, lang: string) {
  const [rows] = await getPool().execute<RowDataPacket[]>(`${select(lang)} ORDER BY l.id`, [auctionId]);
  return rows.map(toLot);
}

export async function getLot(auctionId: number, id: number, lang: string) {
  const [rows] = await getPool().execute<RowDataPacket[]>(`${select(lang)} AND l.id = ?`, [auctionId, id]);
  return rows[0] ? toLot(rows[0]) : null;
}

export async function storeLot(auctionId: number, l: LotInput, userId: number, id?: number): Promise<number> {
  const values = [l.name, l.categoryId, l.description, l.specifications, l.startingPrice, l.bidIncrement];
  if (id) {
    await getPool().execute(
      `UPDATE auction_lots SET name = ?, category_id = ?, description = ?, specifications = ?, starting_price = ?,
       bid_increment = ?, updated_by = ? WHERE id = ? AND auction_id = ? AND deleted_at IS NULL`,
      [...values, userId, id, auctionId]);
    return id;
  }
  const [result] = await getPool().execute<ResultSetHeader>(
    `INSERT INTO auction_lots (name, category_id, description, specifications, starting_price, bid_increment, created_by, auction_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, [...values, userId, auctionId]);
  return result.insertId;
}

export async function removeLot(auctionId: number, id: number, userId: number) {
  await getPool().execute(
    "UPDATE auction_lots SET deleted_at = UTC_TIMESTAMP(), deleted_by = ? WHERE id = ? AND auction_id = ? AND deleted_at IS NULL",
    [userId, id, auctionId]);
}
