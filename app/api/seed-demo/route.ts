import { randomInt } from "node:crypto";
import { put } from "@vercel/blob";
import type { RowDataPacket } from "mysql2/promise";
import { getAuctioneer, storeAuction } from "@/lib/auctions";
import { getPool } from "@/lib/db";
import { DEMO_PHOTO, demoPhotoUrl } from "@/lib/demo-media";
import { listCategories, storeLot } from "@/lib/lots";

export const maxDuration = 60;

const TOTAL = 100;
const VIDEO_AUCTIONS = 5;
const MAX_SIZE = { photo: 100_000, video: 1_000_000 };
const CITIES = ["Dar es Salaam", "Arusha", "Mwanza", "Dodoma", "Zanzibar", "Mbeya", "Morogoro", "Tanga", "Moshi", "Iringa"];
const PRODUCTS: [string, string, number][] = [
  ["Toyota Land Cruiser", "car", 45000000], ["Toyota Hilux Pickup", "pickup truck", 32000000], ["Honda Motorcycle", "motorcycle", 1800000],
  ["Farm Tractor", "tractor", 28000000], ["Diesel Generator", "generator", 3500000], ["Dell Laptop", "laptop", 650000],
  ["Samsung Smartphone", "smartphone", 300000], ["Smart Television", "television", 550000], ["Double Door Refrigerator", "refrigerator", 700000],
  ["Leather Sofa Set", "sofa", 900000], ["Wooden Dining Table", "dining table", 600000], ["Office Desk", "office desk", 250000],
  ["Sewing Machine", "sewing machine", 180000], ["Digital Camera", "camera", 500000], ["Wrist Watch", "wrist watch", 150000],
  ["Gold Necklace", "gold necklace", 1200000], ["Tanzanite Gemstone", "gemstone", 2500000], ["Mountain Bicycle", "bicycle", 280000],
  ["Acoustic Guitar", "guitar", 160000], ["Tingatinga Painting", "painting", 200000],
];
// Demo Auction 001 to 005 also need one video per lot.
const FIRST_WITHOUT_VIDEO = `Demo Auction ${String(VIDEO_AUCTIONS + 1).padStart(3, "0")}`;
const INCOMPLETE = `EXISTS (SELECT 1 FROM auction_lots l WHERE l.auction_id = a.id AND l.deleted_at IS NULL
  AND ((SELECT COUNT(*) FROM media m WHERE m.lot_id = l.id AND m.mime = 'image/jpeg' AND m.deleted_at IS NULL) < 3
    OR (a.title < '${FIRST_WITHOUT_VIDEO}'
      AND NOT EXISTS (SELECT 1 FROM media v WHERE v.lot_id = l.id AND v.mime = 'video/mp4' AND v.deleted_at IS NULL))))`;
const DEMO = "a.created_by = ? AND a.title LIKE 'Demo Auction %' AND a.deleted_at IS NULL";

type Kind = "photo" | "video";
type Found = { name: string; url: string };
type Item = { id: number; duration?: number; src?: { original: string }; video_files?: { file_type: string; width: number | null; link: string }[] };

async function search(kind: Kind, query: string, number: number): Promise<Found[]> {
  const path = kind === "photo" ? "v1/search" : "videos/search";
  const response = await fetch(`https://api.pexels.com/${path}?query=${encodeURIComponent(query)}&per_page=80&page=${number}`,
    { headers: { Authorization: String(process.env.PEXELS_API_KEY) }, next: { revalidate: 86400 } });
  if (!response.ok) throw new Error(response.status === 429 ? "Pexels hourly limit reached. Try again in an hour." : `Pexels error ${response.status}`);
  const data = (await response.json()) as { photos?: Item[]; videos?: Item[] };
  // Short videos first: they are the ones most likely to fit the size limit.
  const items = ((kind === "photo" ? data.photos : data.videos) ?? []).sort((x, y) => (x.duration ?? 0) - (y.duration ?? 0));
  return items.flatMap((item) => {
    const id = String(item.id).padStart(12, "0");
    if (kind === "photo") {
      // Only photos with the standard address can be rebuilt from the id.
      const name = `${DEMO_PHOTO}${id}.jpg`;
      const standard = item.src?.original === `https://images.pexels.com/photos/${item.id}/pexels-photo-${item.id}.jpeg`;
      return standard ? [{ name, url: demoPhotoUrl(name)! }] : [];
    }
    const url = item.video_files?.filter((f) => f.file_type === "video/mp4" && (f.width ?? 0) >= 240).sort((x, y) => (x.width ?? 0) - (y.width ?? 0))[0]?.link;
    return url ? [{ name: `de200000-0000-4000-8000-${id}.mp4`, url }] : [];
  });
}

// Returns null when the file is over the limit, without reading it all when the size is announced.
async function download(url: string, limit: number) {
  const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`Download failed (${response.status})`);
  if (Number(response.headers.get("content-length")) > limit) {
    await response.body?.cancel();
    return null;
  }
  const file = Buffer.from(await response.arrayBuffer());
  return file.length <= limit ? file : null;
}

// Adds one file that has never been used and fits the limit. Only videos are uploaded to Blob.
async function attach(kind: Kind, queries: string[], used: Set<string>, auctionId: number, lotId: number | null, position: number, userId: number) {
  for (const query of queries) {
    for (let number = 1; number <= 3; number++) {
      const results = await search(kind, query, number);
      if (!results.length) break;
      for (const found of results) {
        if (used.has(found.name)) continue;
        used.add(found.name);
        const file = await download(found.url, MAX_SIZE[kind]);
        if (!file) continue;
        const mime = kind === "video" ? "video/mp4" : "image/jpeg";
        if (kind === "video") await put(found.name, file, { access: "public", contentType: mime, addRandomSuffix: false, allowOverwrite: true });
        await getPool().execute(
          "INSERT INTO media (auction_id, lot_id, kind, position, file_name, mime, size, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
          [auctionId, lotId, lotId === null ? "banner" : "lot", position, found.name, mime, file.length, userId]);
        return;
      }
    }
  }
  throw new Error(`No unused ${kind} under the size limit for "${queries[0]}".`);
}

async function findIncomplete(userId: number) {
  const [rows] = await getPool().execute<RowDataPacket[]>(
    `SELECT a.id FROM auctions a WHERE ${DEMO} AND ${INCOMPLETE} ORDER BY a.id LIMIT 1`, [userId]);
  return rows[0] ? Number(rows[0].id) : null;
}

async function progress(userId: number) {
  const [rows] = await getPool().execute<RowDataPacket[]>(
    `SELECT COUNT(*) AS total FROM auctions a WHERE ${DEMO} AND a.published_at IS NOT NULL AND NOT ${INCOMPLETE}`, [userId]);
  return Number(rows[0].total);
}

async function createAuction(userId: number) {
  const [rows] = await getPool().execute<RowDataPacket[]>(`SELECT COUNT(*) AS total FROM auctions a WHERE ${DEMO}`, [userId]);
  const number = Number(rows[0].total) + 1;
  const city = CITIES[number % CITIES.length];
  const categories = await listCategories("en");
  const id = await storeAuction({
    title: `Demo Auction ${String(number).padStart(3, "0")} - ${city}`,
    description: `Test auction with ${PRODUCTS.length} lots in ${city}, Tanzania. For testing only.`,
    location: `${city}, Tanzania`,
    startsAt: new Date(Date.UTC(2027, 0, 1 + randomInt(59), 6 + randomInt(8))),
  }, userId);
  for (const [i, [name, , price]] of PRODUCTS.entries()) {
    await storeLot(id, {
      name,
      categoryId: categories[i % categories.length].id,
      description: `${name} offered for testing. Media is for illustration only.`,
      specifications: "Condition: used, in working order",
      startingPrice: price,
      bidIncrement: Math.max(5000, Math.round(price / 50 / 5000) * 5000),
    }, userId);
  }
  return id;
}

async function fill(auctionId: number, userId: number) {
  const pool = getPool();
  const [names] = await pool.execute<RowDataPacket[]>("SELECT file_name FROM media WHERE file_name LIKE 'de%'");
  const used = new Set(names.map((r) => String(r.file_name)));
  const [banner] = await pool.execute<RowDataPacket[]>(
    "SELECT id FROM media WHERE auction_id = ? AND kind = 'banner' AND deleted_at IS NULL LIMIT 1", [auctionId]);
  if (!banner.length) await attach("photo", ["auction"], used, auctionId, null, 1, userId);
  const [auction] = await pool.execute<RowDataPacket[]>("SELECT title FROM auctions WHERE id = ?", [auctionId]);
  const withVideo = String(auction[0].title) < FIRST_WITHOUT_VIDEO;
  const [lots] = await pool.execute<RowDataPacket[]>(
    "SELECT id, name FROM auction_lots WHERE auction_id = ? AND deleted_at IS NULL ORDER BY id", [auctionId]);
  for (let start = 0; start < lots.length; start += 5) {
    await Promise.all(lots.slice(start, start + 5).map(async (lot) => {
      const query = PRODUCTS.find(([name]) => name === lot.name)?.[1] ?? "product";
      const [media] = await pool.execute<RowDataPacket[]>(
        "SELECT mime FROM media WHERE lot_id = ? AND deleted_at IS NULL", [lot.id]);
      let position = media.length;
      for (let photos = media.filter((m) => m.mime === "image/jpeg").length; photos < 3; photos++) {
        await attach("photo", [query, "product"], used, auctionId, Number(lot.id), ++position, userId);
      }
      if (withVideo && !media.some((m) => m.mime === "video/mp4")) {
        // Small videos are scarce, so general subjects are the fallback.
        await attach("video", [query, "product", "business", "market"], used, auctionId, Number(lot.id), ++position, userId);
      }
    }));
  }
  await pool.execute("UPDATE auctions SET published_at = COALESCE(published_at, UTC_TIMESTAMP()) WHERE id = ?", [auctionId]);
}

function page(done: number, message: string, auto: boolean) {
  const button = done < TOTAL ? `<form method="post"><button>Create demo auctions</button></form>` : "";
  return new Response(
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Demo seeder</title><body style="font-family:sans-serif;padding:32px"><h1>${done} of ${TOTAL} demo auctions</h1><p>${message}</p>${button}${auto && done < TOTAL ? "<script>setTimeout(()=>document.forms[0].submit(),500)</script>" : ""}`,
    { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

export async function GET() {
  const user = await getAuctioneer();
  if (!user) return new Response("Sign in as the auctioneer first.", { status: 403 });
  return page(await progress(user.id), "Each lot gets 3 images, and lots in the first 5 auctions also get 1 video. None is used twice. Keep this tab open until it finishes.", false);
}

export async function POST() {
  const user = await getAuctioneer();
  if (!user) return new Response("Sign in as the auctioneer first.", { status: 403 });
  const before = await progress(user.id);
  if (!process.env.PEXELS_API_KEY) return page(before, "Add PEXELS_API_KEY in Vercel, then redeploy.", false);
  try {
    const unfinished = await findIncomplete(user.id);
    if (unfinished === null && before >= TOTAL) return page(before, "Finished.", false);
    await fill(unfinished ?? await createAuction(user.id), user.id);
  } catch (error) {
    console.error("Seeder failed:", error);
    const reason = error instanceof Error && /^(Pexels|No unused|Download)/.test(error.message) ? error.message : "This step did not finish.";
    return page(before, `${reason.replace(/"/g, "")} Press the button to continue.`, false);
  }
  const done = await progress(user.id);
  return page(done, done < TOTAL ? "Creating the next one..." : "Finished.", true);
}
