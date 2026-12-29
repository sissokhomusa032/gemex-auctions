import { checkRateLimit, rateLimitHeaders } from "@/lib/rate-limit";
import { getPublic } from "@/lib/public";
import { clientRanking } from "@/lib/ranking";
import { getUser } from "@/lib/session";

// Signed-in users read the client ranking of an auction they are allowed to see.
export async function GET(_request: Request, { params }: { params: Promise<{ auctionId: string }> }) {
  const { auctionId } = await params;
  const user = await getUser();
  if (!user) return new Response(null, { status: 401 });
  if (!(await checkRateLimit("ranking", String(user.id), 30, 10000))) {
    return new Response(null, { status: 429, headers: rateLimitHeaders(30, 10000) });
  }
  const auction = /^\d+$/.test(auctionId) ? await getPublic(Number(auctionId), user.id) : null;
  if (!auction) return new Response(null, { status: 404 });
  return Response.json({ clients: await clientRanking(auction.id, user.id) }, { headers: { "Cache-Control": "private, no-store" } });
}
