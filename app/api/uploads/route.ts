import { getAuction, getAuctioneer } from "@/lib/auctions";
import { getLot } from "@/lib/lots";
import { addPart } from "@/lib/media";

// Receives a large file in small pieces.
export async function POST(request: Request) {
  // Refuse requests sent from another website.
  const origin = request.headers.get("origin");
  if (!origin || URL.parse(origin)?.host !== request.headers.get("host")) return new Response(null, { status: 403 });
  const user = await getAuctioneer();
  if (!user) return new Response(null, { status: 403 });

  const query = new URL(request.url).searchParams;
  const number = (name: string) => (/^\d{1,12}$/.test(query.get(name) ?? "") ? Number(query.get(name)) : -1);
  const upload = query.get("upload") ?? "";
  const auctionId = number("auction");
  // No lot means this is the auction banner.
  const lotId = query.get("lot") ? number("lot") : null;
  const offset = number("offset");
  const total = number("total");
  if (!/^[0-9a-f-]{36}$/.test(upload) || offset < 0 || total <= 0) return new Response(null, { status: 400 });
  if (!(await getAuction(auctionId, user.id)) || (lotId !== null && !(await getLot(auctionId, lotId, "en")))) {
    return new Response(null, { status: 404 });
  }

  const data = Buffer.from(await request.arrayBuffer());
  if (data.length > 5 * 1024 * 1024) return new Response(null, { status: 413 });
  try {
    const result = await addPart({ upload, offset, total, auctionId, lotId, userId: user.id }, data);
    return new Response(null, { status: result === "invalid" ? 400 : 200 });
  } catch (error) {
    console.error("Upload failed:", (error as { code?: string }).code);
    return new Response(null, { status: 500 });
  }
}
