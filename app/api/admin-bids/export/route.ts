import { getAdmin } from "@/lib/admin";
import { exportBids, parseBidFilters } from "@/lib/admin-bids";

function allowedOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === request.headers.get("host");
  } catch {
    return false;
  }
}

// East Africa Time, in the same timezone used across the admin panel.
const eat = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Dar_es_Salaam", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});
const dateTime = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const parts = eat.formatToParts(d);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")} ${part("hour")}:${part("minute")}:${part("second")}`;
};
const cell = (value: string, formulaSafe = false) => {
  let text = value;
  // Prevent spreadsheet formula execution when user-entered names are opened in Excel.
  if (formulaSafe && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export async function GET(request: Request) {
  if (!allowedOrigin(request)) return new Response(null, { status: 403 });
  if (!(await getAdmin())) return new Response(null, { status: 403 });
  const params = new URL(request.url).searchParams;
  const filters = parseBidFilters((name) => params.get(name) ?? "");
  const rows = await exportBids(filters);
  if (!rows) {
    return Response.json({ error: "Selection too large to export. Narrow the filters and try again." },
      { status: 413, headers: { "Cache-Control": "private, no-store" } });
  }
  const header = ["Bid reference", "Auction", "Auctioneer", "Lot", "Bidder", "Amount (TZS)", "Status", "Date and time (EAT)"];
  const lines = [header.map((h) => cell(h)).join(",")];
  for (const r of rows) {
    lines.push([
      cell(r.ref), cell(r.auction, true), cell(r.auctioneer, true),
      cell(r.lotNumber === "—" ? "" : `Lot ${r.lotNumber}: ${r.lot}`, true),
      cell(r.bidder, true), cell(r.amount), cell(r.status), cell(dateTime(r.at)),
    ].join(","));
  }
  const today = dateTime(new Date().toISOString()).slice(0, 10);
  return new Response(`\uFEFF${lines.join("\r\n")}\r\n`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="gemex-bids-${today}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
