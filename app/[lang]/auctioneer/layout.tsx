import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { DashboardShell } from "@/components/auctioneer/shell";
import { getAuctioneer } from "@/lib/auctions";
import { isAdmin } from "@/lib/admin";
import { countStartingSoon } from "@/lib/dashboard";
import { getDictionary } from "@/lib/i18n";
import { activeSessionId } from "@/lib/live";
import { getUser } from "@/lib/session";

async function Guard({ params, children }: { params: Promise<{ lang: string }>; children: React.ReactNode }) {
  await connection();
  const { lang } = await params;
  if (!(await getUser())) redirect(`/${lang}/login?next=/${lang}/auctioneer`);
  const user = await getAuctioneer();
  if (!user) notFound();
  const d = getDictionary(lang);

  return (
    <DashboardShell lang={lang} name={user.name} alerts={await countStartingSoon(user.id)} t={d.dashboard} logoutLabel={d.common.logout} brand={d.common.brand} liveId={await activeSessionId(user.id)} admin={await isAdmin(user.id)}>
      {children}
    </DashboardShell>
  );
}

export default function AuctioneerLayout({ children, params }: LayoutProps<"/[lang]/auctioneer">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-surface" />}>
      <Guard params={params}>{children}</Guard>
    </Suspense>
  );
}
