import { listLots } from "@/lib/lots";
import { listLotMedia } from "@/lib/media";
import { getStage } from "@/lib/stage";
import { getUser } from "@/lib/session";

// Signed-in users read what is on stage now. Lot numbers follow the lot order.
export async function GET(request: Request, { params }: RouteContext<"/api/live/[auctionId]/state">) {
  const { auctionId } = await params;
  const user = await getUser();
  if (!user) return new Response(null, { status: 401 });
  const stage = /^\d+$/.test(auctionId) ? await getStage(Number(auctionId), user.id) : null;
  if (!stage) return new Response(null, { status: 404 });

  const lots = await listLots(Number(auctionId), new URL(request.url).searchParams.get("lang") ?? "en");
  const index = lots.findIndex((lot) => lot.id === stage.lotId);
  const lot = index < 0 ? null : { ...lots[index], number: index + 1, media: await listLotMedia(lots[index].id) };
  return Response.json({ status: stage.status, lot }, { headers: { "Cache-Control": "no-store" } });
}
