import { getAdmin } from "@/lib/admin";
import { monitorState, monitorToken } from "@/lib/admin-live";
import { checkRateLimit } from "@/lib/rate-limit";

type Context = { params: Promise<{ id: string }> };

function allowedOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === request.headers.get("host");
  } catch {
    return false;
  }
}

async function check(request: Request, context: Context) {
  if (!allowedOrigin(request)) return null;
  const admin = await getAdmin();
  const { id } = await context.params;
  return admin && /^\d+$/.test(id) ? { admin, id: Number(id) } : null;
}

// Authoritative, cached monitoring snapshot. Only signed-in administrators may read it.
export async function GET(request: Request, context: Context) {
  const ok = await check(request, context);
  if (!ok) return new Response(null, { status: 403 });
  const lang = new URL(request.url).searchParams.get("lang") ?? "en";
  const state = await monitorState(ok.id, lang);
  if (!state) return new Response(null, { status: 404 });
  return Response.json(state, { headers: { "Cache-Control": "private, no-store" } });
}

// A hidden, watch-only LiveKit token. Cannot publish, moderate or block anyone.
export async function POST(request: Request, context: Context) {
  const ok = await check(request, context);
  if (!ok) return new Response(null, { status: 403 });
  if (!(await checkRateLimit("admin_monitor_token", String(ok.admin.id), 20, 60000))) {
    return new Response(null, { status: 429 });
  }
  const token = await monitorToken(ok.id, ok.admin);
  return token ? Response.json(token, { headers: { "Cache-Control": "private, no-store" } }) : new Response(null, { status: 409 });
}
