import { createReadStream, existsSync } from "node:fs";
import { Readable } from "node:stream";
import { get } from "@vercel/blob";
import { getAdmin } from "@/lib/admin";
import { getAuctioneer } from "@/lib/auctions";
import { demoPhotoUrl } from "@/lib/demo-media";
import { findMedia } from "@/lib/media";

// Changes to media go through server actions; this route only serves files.
export async function GET(request: Request, { params }: RouteContext<"/api/media/[id]">) {
  const { id } = await params;
  let media = /^\d+$/.test(id) ? await findMedia(Number(id)) : null;
  // Administrators also see the files of cancelled auctions.
  if (!media && /^\d+$/.test(id) && (await getAdmin())) media = await findMedia(Number(id), true);
  // Drafts are visible to their owner and to administrators only.
  if (!media || (!media.published && (await getAuctioneer())?.id !== media.ownerId && !(await getAdmin()))) {
    return new Response(null, { status: 404 });
  }

  // A failed lookup returns 404 below, so the page shows the default picture.
  const demo = await demoPhotoUrl(media.name).catch((error) => {
    console.error("Demo photo failed", id, error);
    return null;
  });
  if (demo) return new Response(null, { status: 302, headers: { Location: demo, "Cache-Control": "private, max-age=86400" } });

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
  // Older files are in storage/; newer ones are in the public Blob store.
  let stream: ReadableStream;
  if (existsSync(media.file)) stream = Readable.toWeb(createReadStream(media.file, { start, end })) as ReadableStream;
  else {
    const blob = await get(media.name, { access: "public", useCache: !partial, headers: partial ? { range: `bytes=${start}-${end}` } : undefined })
      .catch((error) => {
        console.error("Media read failed", id, error);
        return null;
      });
    if (!blob?.stream) return new Response(null, { status: 404 });
    stream = blob.stream;
  }
  return new Response(stream, { status: partial ? 206 : 200, headers });
}
