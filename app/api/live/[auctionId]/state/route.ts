import { getBidding } from "@/lib/bids";
import { listLots } from "@/lib/lots";
import { listLotMedia } from "@/lib/media";
import { access, roomState } from "@/lib/room";
import { getManualLot, getStage } from "@/lib/stage";
import { getUser } from "@/lib/session";

// Signed-in users read what is on stage now. Saved lot numbers follow the lot order.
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
  let lot = null;
  if (stage.manualId) {
    const manual = await getManualLot(stage.sessionId, stage.manualId);
    if (manual) lot = { ...manual, source: "manual" as const, name: null, category: null, description: "", specifications: "", media: [] };
  } else if (stage.lotId) {
    const lots = await listLots(Number(auctionId), lang);
    const index = lots.findIndex((item) => item.id === stage.lotId);
    if (index >= 0) lot = { ...lots[index], source: "lot" as const, number: String(index + 1).padStart(3, "0"), media: await listLotMedia(lots[index].id) };
  }
  // getBidding needs only these fields; the rest of the lot is for the response.
  const bidding = lot
    ? await getBidding(Number(auctionId), { source: lot.source, id: lot.id, startingPrice: lot.startingPrice, bidIncrement: lot.bidIncrement }, user.id)
    : null;
  const room = await roomState(stage.sessionId, allowed, lang);
  return Response.json({ sessionId: stage.sessionId, status: stage.status, lot, bidding, room }, { headers: { "Cache-Control": "no-store" } });
}
