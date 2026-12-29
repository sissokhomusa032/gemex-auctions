import { Suspense } from "react";
import { AuctionList } from "@/components/auctions/auction-list";
import { ToDashboard } from "@/components/auth/to-dashboard";

export default async function Home({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  return (
    <>
      <Suspense>
        <ToDashboard lang={lang} />
      </Suspense>
      <Suspense fallback={<div className="mx-auto h-96 max-w-6xl animate-pulse rounded-xl bg-surface" />}>
        <AuctionList lang={lang} />
      </Suspense>
    </>
  );
}
