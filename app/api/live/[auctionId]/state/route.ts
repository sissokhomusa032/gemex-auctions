import { getBidding } from "@/lib/bids";
import { listLots } from "@/lib/lots";
import { listLotMedia } from "@/lib/media";
import { access, roomState } from "@/lib/room";
import { getStage } from "@/lib/stage";
import { getUser } from "@/lib/session";

// Signed-in users read what is on stage now. Lot numbers follow the lot order.
export async function GET(request: Request, { params }: RouteContext<"/api/live/[auctionId]/state">) {
  const { auctionId } = await params;
  const user = await getUser();
  if (!user) return new Response(null, { status: 401 });
  const stage = /^\d+$/.test(auctionId) ? await getStage(Number(auctionId), user.id) : null;
  if (!stage) return new Response(null, { status: 404 });
  const allowed = await access(stage.sessionId, user.id);
  if (!allowed) return new Response(null, { status: 404 });
  if (allowed.blocked) return new Response(null, { status: 403 });

  const lang = new URL(request.url).searchParams.get("lang") ?? "en";
  const lots = await listLots(Number(auctionId), lang);
  const index = lots.findIndex((lot) => lot.id === stage.lotId);
  const lot = index < 0 ? null : { ...lots[index], number: index + 1, media: await listLotMedia(lots[index].id) };
  const bidding = lot ? await getBidding(Number(auctionId), lot, user.id) : null;
  const room = await roomState(stage.sessionId, allowed, user.id, lang);
  return Response.json({ sessionId: stage.sessionId, status: stage.status, lot, bidding, room }, { headers: { "Cache-Control": "no-store" } });
}
