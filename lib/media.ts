import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, open, rename, stat } from "node:fs/promises";
import path from "node:path";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { getPool } from "./db";

// Files are stored outside public/ and are only served by /api/media/[id].
export const STORAGE = path.join(process.cwd(), "storage");
const MB = 1024 * 1024;
export const MAX_UPLOAD = 200 * MB;

export type Media = { id: number; mime: string; primary: boolean };

// The type comes from the file's first bytes, never from its name.
function detect(b: Buffer) {
  const text = (from: number, to: number) => b.toString("latin1", from, to);
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: "image/jpeg", ext: "jpg", max: 10 * MB };
  if (text(0, 8) === "\x89PNG\r\n\x1a\n") return { mime: "image/png", ext: "png", max: 10 * MB };
  if (text(0, 4) === "RIFF" && text(8, 12) === "WEBP") return { mime: "image/webp", ext: "webp", max: 10 * MB };
  if (text(4, 8) === "ftyp" && /^(isom|iso2|mp41|mp42|avc1|M4V )/.test(text(8, 12))) return { mime: "video/mp4", ext: "mp4", max: MAX_UPLOAD };
  if (text(0, 4) === "\x1a\x45\xdf\xa3") return { mime: "video/webm", ext: "webm", max: MAX_UPLOAD };
  return null;
}

// lotId null means the file is the auction banner.
export type Part = { upload: string; offset: number; total: number; auctionId: number; lotId: number | null; userId: number };

// Adds one piece of a file. The last piece checks the file and saves it.
export async function addPart(p: Part, data: Buffer): Promise<"more" | "done" | "invalid"> {
  const folder = path.join(STORAGE, "tmp");
  await mkdir(folder, { recursive: true });
  const temp = path.join(folder, `${p.upload}.part`);
  const size = await stat(temp).then((s) => s.size, () => 0);
  if (size !== p.offset || !data.length || size + data.length > p.total || p.total > MAX_UPLOAD) return "invalid";

  const file = await open(temp, "a");
  try {
    await file.writeFile(data);
  } finally {
    await file.close();
  }
  if (size + data.length < p.total) return "more";

  const head = Buffer.alloc(12);
  const reader = await open(temp, "r");
  try {
    await reader.read(head, 0, 12, 0);
  } finally {
    await reader.close();
  }
  const type = detect(head);
  // A rejected file stays in storage/tmp. Nothing serves that folder.
  if (!type || p.total > type.max || (p.lotId === null && !type.mime.startsWith("image/"))) return "invalid";

  const name = `${randomUUID()}.${type.ext}`;
  await rename(temp, path.join(STORAGE, name));
  const [result] = await getPool().execute<ResultSetHeader>(
    `INSERT INTO media (auction_id, lot_id, kind, position, file_name, mime, size, created_by)
     SELECT ?, ?, ?, COALESCE(MAX(position), 0) + 1, ?, ?, ?, ? FROM media WHERE lot_id <=> ? AND auction_id = ?`,
    [p.auctionId, p.lotId, p.lotId === null ? "banner" : "lot", name, type.mime, p.total, p.userId, p.lotId, p.auctionId]);
  // A new banner replaces the old one.
  if (p.lotId === null) {
    await getPool().execute(
      `UPDATE media SET deleted_at = UTC_TIMESTAMP(), deleted_by = ?
       WHERE auction_id = ? AND kind = 'banner' AND id <> ? AND deleted_at IS NULL`, [p.userId, p.auctionId, result.insertId]);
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

export async function findMedia(id: number) {
  const [rows] = await getPool().execute<RowDataPacket[]>(
    `SELECT m.file_name, m.mime, m.size, m.lot_id, a.id AS auction_id, a.published_at, a.created_by AS owner FROM media m
     JOIN auctions a ON a.id = m.auction_id AND a.deleted_at IS NULL
     LEFT JOIN auction_lots l ON l.id = m.lot_id
     WHERE m.id = ? AND m.deleted_at IS NULL AND l.deleted_at IS NULL`, [id]);
  const r = rows[0];
  if (!r) return null;
  return {
    file: path.join(STORAGE, String(r.file_name)), mime: String(r.mime), size: Number(r.size),
    published: r.published_at !== null, ownerId: Number(r.owner), lotId: r.lot_id ? Number(r.lot_id) : null,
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
