import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { getAuctioneer } from "@/lib/auctions";
import { findMedia } from "@/lib/media";

// Changes to media go through server actions; this route only serves files.
export async function GET(request: Request, { params }: RouteContext<"/api/media/[id]">) {
  const { id } = await params;
  const media = /^\d+$/.test(id) ? await findMedia(Number(id)) : null;
  // Drafts are visible to their owner only.
  if (!media || (!media.published && (await getAuctioneer())?.id !== media.ownerId)) return new Response(null, { status: 404 });

  let start = 0;
  let end = media.size - 1;
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "");
  const partial = Boolean(range && (range[1] || range[2]));
  if (partial && range) {
    if (range[1]) {
      start = Number(range[1]);
      if (range[2]) end = Math.min(Number(range[2]), end);
    } else start = Math.max(0, media.size - Number(range[2]));
    if (start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${media.size}` } });
  }

  const headers = new Headers({
    "Content-Type": media.mime, "Content-Length": String(end - start + 1), "Accept-Ranges": "bytes",
    "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-cache",
  });
  if (partial) headers.set("Content-Range", `bytes ${start}-${end}/${media.size}`);
  const stream = Readable.toWeb(createReadStream(media.file, { start, end })) as ReadableStream;
  return new Response(stream, { status: partial ? 206 : 200, headers });
}
