import { connection } from "next/server";
import { Suspense } from "react";
import { DashboardShell } from "@/components/auctioneer/shell";
import { getAuction, getAuctioneer } from "@/lib/auctions";
import { countStartingSoon } from "@/lib/dashboard";
import { getDictionary } from "@/lib/i18n";
import { activeSessionId } from "@/lib/live";

// The auctioneer sees their own auction (and its lots) inside the dashboard.
// Everyone else sees the normal public page.
async function Frame({ params, children }: { params: Promise<{ lang: string; id: string }>; children: React.ReactNode }) {
  await connection();
  const { lang, id } = await params;
  const user = /^\d+$/.test(id) ? await getAuctioneer() : null;
  if (!user || !(await getAuction(Number(id), user.id))) return children;
  const d = getDictionary(lang);

  return (
    // data-in-dashboard hides the public header and footer (see globals.css).
    <div data-in-dashboard>
      <DashboardShell lang={lang} name={user.name} alerts={await countStartingSoon(user.id)} t={d.dashboard} logoutLabel={d.common.logout} brand={d.common.brand} liveId={await activeSessionId(user.id)}>
        {children}
      </DashboardShell>
    </div>
  );
}

export default function PublicAuctionLayout({ children, params }: LayoutProps<"/[lang]/auctions/[id]">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-surface" />}>
      <Frame params={params}>{children}</Frame>
    </Suspense>
  );
}
