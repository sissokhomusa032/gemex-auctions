import { getAdmin } from "@/lib/admin";
import { bidDetail, bidIndicators, bidSummary, changeMark, liveRounds } from "@/lib/admin-bids";

function allowedOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === request.headers.get("host");
  } catch {
    return false;
  }
}

// Admin-only read of live bidding panels and bid details. Never writes to bidding tables.
export async function GET(request: Request) {
  if (!allowedOrigin(request)) return new Response(null, { status: 403 });
  if (!(await getAdmin())) return new Response(null, { status: 403 });
  const url = new URL(request.url);
  const detail = url.searchParams.get("detail");
  if (detail) {
    const found = await bidDetail(detail.slice(0, 40));
    return found
      ? Response.json(found, { headers: { "Cache-Control": "private, no-store" } })
      : new Response(null, { status: 404 });
  }
  const [summary, live, indicators, mark] = await Promise.all([
    bidSummary(), liveRounds(), bidIndicators(), changeMark(),
  ]);
  return Response.json({ summary, live, indicators, mark }, { headers: { "Cache-Control": "private, no-store" } });
}
