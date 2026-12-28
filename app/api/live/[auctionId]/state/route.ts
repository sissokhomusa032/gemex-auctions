import { roundSnapshot, viewerBidding, broadcastFromState, readAuctionState, syncAuctionState } from "@/lib/bids";
import { shared } from "@/lib/cache";
import { getReadPool } from "@/lib/db";
import { listLots } from "@/lib/lots";
import { listLotMedia } from "@/lib/media";
import { metric } from "@/lib/metrics";
import { checkRateLimit, rateLimitHeaders } from "@/lib/rate-limit";
import { access, roomState } from "@/lib/room";
import { getUser } from "@/lib/session";
import { getManualLot, getStage } from "@/lib/stage";
import { deliveryMode } from "@/lib/streaming";

async function stageLot(auctionId: number, sessionId: number, lotId: number | null, manualId: number | null, lang: string) {
  if (manualId) {
    const manual = await getManualLot(sessionId, manualId);
    return manual ? { ...manual, source: "manual" as const, name: null, category: null, description: "", specifications: "", media: [] } : null;
  }
  if (!lotId) return null;
  const lots = await listLots(auctionId, lang);
  const index = lots.findIndex((item) => item.id === lotId);
  return index >= 0
    ? { ...lots[index], source: "lot" as const, number: String(index + 1).padStart(3, "0"), media: await listLotMedia(lots[index].id) }
    : null;
}

// Signed-in users read what is on stage now. Saved lot numbers follow the lot order.
export async function GET(request: Request, { params }: RouteContext<"/api/live/[auctionId]/state">) {
  const { auctionId } = await params;
  const user = await getUser();
  if (!user) return new Response(null, { status: 401 });
  metric("state_requests");
  if (!(await checkRateLimit("state", String(user.id), 60, 10000))) {
    return new Response(null, { status: 429, headers: rateLimitHeaders(60, 10000) });
  }
  const stage = /^\d+$/.test(auctionId) ? await getStage(Number(auctionId), user.id) : null;
  if (!stage) return new Response(null, { status: 404 });
  // Who may see this, and whether they are blocked, is read fresh on every request.
  const allowed = await access(stage.sessionId, user.id);
  if (!allowed) return new Response(null, { status: 404 });
  if (allowed.blocked) return new Response(null, { status: 403 });

  let state = await readAuctionState(getReadPool(), stage.sessionId);
  if (!state) state = await syncAuctionState(stage.sessionId);
  const version = Number(state?.state_version ?? 0);
  const lotKey = `${stage.lotId ?? 0}:${stage.manualId ?? 0}`;
  const lang = new URL(request.url).searchParams.get("lang") ?? "en";
  const etag = `"${version}:${lotKey}:${lang}:${allowed.canModerate ? 1 : 0}"`;
  if (request.headers.get("if-none-match") === etag) {
    metric("state_not_modified");
    return new Response(null, { status: 304, headers: { ETag: etag, "Cache-Control": "private, no-store" } });
  }

  const lot = await shared(`lot:${stage.sessionId}:${lotKey}:${lang}`, () =>
    stageLot(Number(auctionId), stage.sessionId, stage.lotId, stage.manualId, lang));
  const snapshot = await shared(`bids:${stage.sessionId}:v${version}`, () => roundSnapshot(stage.sessionId));
  const bidding = lot && snapshot ? viewerBidding(snapshot, user.id, allowed.canModerate) : null;
  const room = await roomState(stage.sessionId, allowed, lang, version);
  const delivery = deliveryMode(room.watching, Boolean(process.env.STREAM_HLS_URL || process.env.STREAM_HLS_BASE));
  return Response.json(
    { sessionId: stage.sessionId, status: stage.status, lot, bidding, room, version, deliveryMode: delivery,
      authoritative: state ? broadcastFromState(state) : null },
    { headers: { "Cache-Control": "private, no-store", ETag: etag } },
  );
}
