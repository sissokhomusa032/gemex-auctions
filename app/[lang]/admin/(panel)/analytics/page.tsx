import { Suspense } from "react";
import { loading } from "@/components/admin/ui";
import { queryRows, requireAdmin } from "@/lib/admin";
import "@/components/auctioneer/auction-table.css";

async function Analytics({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  await requireAdmin(lang, "/analytics");
  const hosts = await queryRows(
    `SELECT u.id, u.full_name, COUNT(DISTINCT a.id) AS auctions, COUNT(w.id) AS sold, COALESCE(SUM(w.amount), 0) AS total
     FROM users u JOIN auctions a ON a.created_by = u.id AND a.deleted_at IS NULL
     LEFT JOIN live_lot_results w ON w.auction_id = a.id AND w.deleted_at IS NULL
     GROUP BY u.id, u.full_name ORDER BY total DESC, auctions DESC`);
  const sum = (key: "auctions" | "sold" | "total") => hosts.reduce((n, row) => n + Number(row[key]), 0);
  const number = (value: number) => value.toLocaleString("en-US");

  return (
    <div className="erp-page mx-auto max-w-6xl">
      <div className="erp-cards">
        {([["Auctions", sum("auctions")], ["Lots sold", sum("sold")], ["Sales (TZS)", sum("total")]] as const).map(([label, value]) => (
          <div key={label} className="erp-card">
            <span className="erp-card-title">{label}</span>
            <span className="erp-card-count">{number(value)}</span>
          </div>
        ))}
      </div>
      {!hosts.length ? <div className="erp-empty">No auctions yet.</div> : (
        <div className="overflow-x-auto rounded-md border border-border bg-background">
          <table className="erp-table">
            <thead>
              <tr><th>Auctioneer</th><th>Auctions</th><th>Lots sold</th><th className="is-right">Sales (TZS)</th></tr>
            </thead>
            <tbody>
              {hosts.map((row) => (
                <tr key={row.id}>
                  <td>{row.full_name}</td>
                  <td>{Number(row.auctions)}</td>
                  <td>{Number(row.sold)}</td>
                  <td className="is-right">{number(Number(row.total))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default function AdminAnalyticsPage({ params }: PageProps<"/[lang]/admin/analytics">) {
  return (
    <Suspense fallback={loading}>
      <Analytics params={params} />
    </Suspense>
  );
}
