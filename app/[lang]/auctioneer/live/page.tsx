import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getAuctioneer } from "@/lib/auctions";
import { activeSessionId } from "@/lib/live";

// The menu's "Go Live": back to the running session, or to the list to choose an auction.
async function Go({ params }: { params: Promise<{ lang: string }> }) {
  await connection();
  const { lang } = await params;
  const user = await getAuctioneer();
  const id = user ? await activeSessionId(user.id) : null;
  redirect(id ? `/${lang}/auctioneer/live/${id}` : `/${lang}/auctioneer/auctions`);
  return null;
}

export default function LiveIndex({ params }: PageProps<"/[lang]/auctioneer/live">) {
  return (
    <Suspense>
      <Go params={params} />
    </Suspense>
  );
}
