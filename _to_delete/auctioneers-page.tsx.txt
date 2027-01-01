import { Suspense } from "react";
import { AuctioneerTable } from "@/components/admin/auctioneer-table";
import { eastAfricaDate, loading } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin";
import { listAuctioneers } from "@/lib/auctioneers";

async function Auctioneers({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  const admin = await requireAdmin(lang, "/auctioneers");
  const date = (value: Date | null) => (value ? eastAfricaDate.format(value) : "");
  const rows = (await listAuctioneers()).map((row) => ({ ...row, created: date(row.created), verified: date(row.verified), deactivated: date(row.deactivated) }));

  // The dashboard header already shows the page name.
  return <AuctioneerTable userId={admin.id} rows={rows} />;
}

export default function AdminAuctioneersPage({ params }: PageProps<"/[lang]/admin/auctioneers">) {
  return (
    <Suspense fallback={loading}>
      <Auctioneers params={params} />
    </Suspense>
  );
}
