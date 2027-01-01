import "server-only";
import path from "node:path";
import { get, head } from "@vercel/blob";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { getPool } from "./db";

// New files are kept in a private Blob store; older ones are still in storage/. Both are only served by /api/media/[id].
export const STORAGE = path.join(process.cwd(), "storage");
const MB = 1024 * 1024;

export type Media = { id: number; mime: string; primary: boolean };

const MIMES: Record<string, string> = {
  jpg: "image/jpeg", png: "image/png", webp: "image/webp", mp4: "video/mp4", webm: "video/webm",
};

export const isFileName = (name: unknown): name is string => typeof name === "string" && /^[0-9a-f-]{36}\.(jpg|png|webp|mp4|webm)$/.test(name);
export const mimeOf = (name: string) => (isFileName(name) ? MIMES[name.split(".")[1]] : null);
export const maxSize = (mime: string) => (mime.startsWith("video/") ? 200 : 10) * MB;

// The type comes from the file's first bytes, never from its name.
function detect(b: Buffer) {
  const text = (from: number, to: number) => b.toString("latin1", from, to);
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (text(0, 8) === "\x89PNG\r\n\x1a\n") return "image/png";
  if (text(0, 4) === "RIFF" && text(8, 12) === "WEBP") return "image/webp";
  if (text(4, 8) === "ftyp" && /^(isom|iso2|mp41|mp42|avc1|M4V )/.test(text(8, 12))) return "video/mp4";
  if (text(0, 4) === "\x1a\x45\xdf\xa3") return "video/webm";
  return null;
}

export async function isRecorded(name: string) {
  const [rows] = await getPool().execute<RowDataPacket[]>("SELECT id FROM media WHERE file_name = ? LIMIT 1", [name]);
  return rows.length > 0;
}

// Checks a file that is already in Blob and records it. lotId null means the file is the auction banner.
export async function saveUpload(name: string, auctionId: number, lotId: number | null, userId: number): Promise<"done" | "invalid" | "exists"> {
  if (await isRecorded(name)) return "exists";
  const { size } = await head(name);
  const start = await get(name, { access: "public", useCache: false, headers: { range: "bytes=0-11" } });
  if (!start?.stream) return "invalid";
  const mime = detect(Buffer.from(await new Response(start.stream).arrayBuffer()));
  if (!mime || mime !== mimeOf(name) || size > maxSize(mime) || (lotId === null && !mime.startsWith("image/"))) return "invalid";

  const [result] = await getPool().execute<ResultSetHeader>(
    `INSERT INTO media (auction_id, lot_id, kind, position, file_name, mime, size, created_by)
     SELECT ?, ?, ?, COALESCE(MAX(position), 0) + 1, ?, ?, ?, ? FROM media WHERE lot_id <=> ? AND auction_id = ?`,
    [auctionId, lotId, lotId === null ? "banner" : "lot", name, mime, size, userId, lotId, auctionId]);
  // A new banner replaces the old one.
  if (lotId === null) {
    await getPool().execute(
      `UPDATE media SET deleted_at = UTC_TIMESTAMP(), deleted_by = ?
       WHERE auction_id = ? AND kind = 'banner' AND id <> ? AND deleted_at IS NULL`, [userId, auctionId, result.insertId]);
  }
  return "done";
}

const toMedia = (r: RowDataPacket): Media => ({ id: Number(r.id), mime: String(r.mime), primary: Boolean(r.is_primary) });

export async function listLotMedia(lotId: number) {
  const [rows] = await getPool().execute<RowDataPacket[]>(
    "SELECT id, mime, is_primary FROM media WHERE lot_id = ? AND deleted_at IS NULL ORDER BY position, id", [lotId]);
  return rows.map(toMedia);
}

// Older photos and videos that belong to the auction itself and are not the banner.
export async function listAuctionMedia(auctionId: number) {
  const [rows] = await getPool().execute<RowDataPacket[]>(
    "SELECT id, mime, is_primary FROM media WHERE auction_id = ? AND kind = 'gallery' AND deleted_at IS NULL ORDER BY id", [auctionId]);
  return rows.map(toMedia);
}

// cancelled also returns files of cancelled auctions; only pass it for administrators.
export async function findMedia(id: number, cancelled = false) {
  const [rows] = await getPool().execute<RowDataPacket[]>(
    `SELECT m.file_name, m.mime, m.size, m.lot_id, a.id AS auction_id, a.published_at, a.created_by AS owner FROM media m
     JOIN auctions a ON a.id = m.auction_id${cancelled ? "" : " AND a.deleted_at IS NULL"}
     LEFT JOIN auction_lots l ON l.id = m.lot_id
     WHERE m.id = ? AND m.deleted_at IS NULL AND l.deleted_at IS NULL`, [id]);
  const r = rows[0];
  if (!r) return null;
  const name = String(r.file_name);
  return {
    name, file: path.join(STORAGE, name), mime: String(r.mime), size: Number(r.size),
    published: r.published_at !== null, ownerId: Number(r.owner), lotId: r.lot_id ? Number(r.lot_id) : null,
    auctionId: Number(r.auction_id),
  };
}

export async function removeMedia(id: number, userId: number) {
  await getPool().execute(
    "UPDATE media SET deleted_at = UTC_TIMESTAMP(), deleted_by = ? WHERE id = ? AND deleted_at IS NULL", [userId, id]);
}

export async function setPrimary(lotId: number, mediaId: number, userId: number) {
  await getPool().execute(
    `UPDATE media SET is_primary = (id = ?), updated_by = ?
     WHERE lot_id = ? AND deleted_at IS NULL`, [mediaId, userId, lotId]);
}

// Swaps a file with its neighbour and numbers the list again.
export async function moveMedia(lotId: number, mediaId: number, step: -1 | 1, userId: number) {
  const ids = (await listLotMedia(lotId)).map((m) => m.id);
  const from = ids.indexOf(mediaId);
  const to = from + step;
  if (from < 0 || to < 0 || to >= ids.length) return;
  [ids[from], ids[to]] = [ids[to], ids[from]];
  for (const [index, id] of ids.entries()) {
    await getPool().execute("UPDATE media SET position = ?, updated_by = ? WHERE id = ? AND lot_id = ?", [index + 1, userId, id, lotId]);
  }
}
