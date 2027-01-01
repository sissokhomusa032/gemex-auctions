import { getAdmin } from "@/lib/admin";
import { changeMark } from "@/lib/admin-bids";
import { subscribeAuction } from "@/lib/coordination";
import { getReadPool } from "@/lib/db";
import type { RowDataPacket } from "mysql2/promise";

function allowedOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === request.headers.get("host");
  } catch {
    return false;
  }
}

// Reuses the existing auction pub/sub bus. Only pushes a change mark; the page reads authoritative rows.
export async function GET(request: Request) {
  if (!allowedOrigin(request)) return new Response(null, { status: 403 });
  if (!(await getAdmin())) return new Response(null, { status: 403 });

  const [open] = await getReadPool().query<RowDataPacket[]>(
    `SELECT DISTINCT r.session_id FROM live_lot_rounds r
     JOIN live_sessions s ON s.id = r.session_id AND s.deleted_at IS NULL AND s.status IN ('live','paused')
     WHERE r.status = 'open' AND r.deleted_at IS NULL LIMIT 100`);

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      let sent = "";
      const send = (event: string, data: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${data}\n\n`));
        } catch {
          closed = true;
        }
      };
      const push = async (force = false) => {
        if (closed) return;
        try {
          const mark = await changeMark();
          if (force || mark !== sent) {
            sent = mark;
            send("bids", JSON.stringify({ mark }));
          }
        } catch {
          // A transient database error is retried on the next tick.
        }
      };

      // A request that is already gone gets no timers or listeners.
      if (request.signal.aborted) {
        closed = true;
        controller.close();
        return;
      }

      void push(true);
      const poll = setInterval(() => void push(), 1500);
      const ping = setInterval(() => send("ping", "{}"), 20000);
      const offs: (() => void)[] = [];
      const stop = () => {
        if (closed) return;
        closed = true;
        clearInterval(poll);
        clearInterval(ping);
        offs.forEach((off) => off());
        try { controller.close(); } catch {}
      };
      // Registered before any await, so a tab that closes early cannot leave timers or listeners running.
      request.signal.addEventListener("abort", stop, { once: true });
      await Promise.all(open.map(async (r) => {
        const off = await subscribeAuction(Number(r.session_id), () => void push());
        if (closed) off();
        else offs.push(off);
      }));
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
