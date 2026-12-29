import "server-only";
import type { RowDataPacket } from "mysql2/promise";
import { getReadPool } from "./db";

// Each client of one auction, ranked by their highest bid. On a tie, the earlier bid ranks first.
export async function clientRanking(auctionId: number, userId: number) {
  const [rows] = await getReadPool().execute<RowDataPacket[]>(
    `SELECT b.user_id, u.full_name, MAX(b.amount) AS top, COUNT(*) AS bids,
       (SELECT MIN(x.id) FROM live_bids x WHERE x.auction_id = b.auction_id AND x.user_id = b.user_id
         AND x.deleted_at IS NULL AND x.amount = MAX(b.amount)) AS first_top
     FROM live_bids b JOIN users u ON u.id = b.user_id
     WHERE b.auction_id = ? AND b.deleted_at IS NULL
     GROUP BY b.auction_id, b.user_id, u.full_name
     ORDER BY top DESC, first_top LIMIT 100`, [auctionId]);
  return rows.map((r) => ({
    name: String(r.full_name), amount: String(r.top), bids: Number(r.bids), mine: Number(r.user_id) === userId,
  }));
}
