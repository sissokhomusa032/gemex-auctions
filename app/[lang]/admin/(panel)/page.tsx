import Link from "next/link";
import { Suspense } from "react";
import { loading } from "@/components/admin/ui";
import { queryRows, requireAdmin } from "@/lib/admin";

async function Dashboard({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  await requireAdmin(lang);
  const [totals] = await queryRows(
    `SELECT
       (SELECT COUNT(*) FROM users WHERE role = 'auctioneer' AND deleted_at IS NULL) AS auctioneers,
       (SELECT COUNT(*) FROM auctions WHERE deleted_at IS NULL) AS auctions,
       (SELECT COUNT(*) FROM live_sessions WHERE status IN ('ready','live','paused') AND deleted_at IS NULL) AS open_rooms,
       (SELECT COUNT(*) FROM live_lot_results WHERE deleted_at IS NULL) AS winners`);

  return (
    <div className="mx-auto grid max-w-6xl grid-cols-2 gap-3 lg:grid-cols-4">
      {([
        ["Auctioneers", totals.auctioneers, "auctioneers"],
        ["Auctions", totals.auctions, "auctions"],
        ["Open rooms", totals.open_rooms, "auctions"],
        ["Winners", totals.winners, "winners"],
      ] as const).map(([label, value, page]) => (
        <Link key={label} href={`/${lang}/admin/${page}`} className="rounded-2xl border border-border bg-background p-5 hover:border-primary">
          <span className="block text-sm text-muted">{label}</span>
          <span className="mt-1 block font-display text-3xl text-primary-strong">{Number(value)}</span>
        </Link>
      ))}
    </div>
  );
}

export default function AdminPage({ params }: PageProps<"/[lang]/admin">) {
  return (
    <Suspense fallback={loading}>
      <Dashboard params={params} />
    </Suspense>
  );
}
