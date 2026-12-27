import { Suspense } from "react";
import { AuctionList } from "@/components/auctions/auction-list";
import { ToDashboard } from "@/components/auth/to-dashboard";
import { getDictionary } from "@/lib/i18n";

export default async function Home({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  const d = getDictionary(lang);
  return (
    <>
    <Suspense>
      <ToDashboard lang={lang} />
    </Suspense>
    <section className="hero mx-auto -mt-6 max-w-6xl rounded-xl px-6 py-7 sm:px-10">
      <h1 className="font-display text-3xl leading-tight sm:text-4xl">{d.home.title}</h1>
      <p className="mt-2 max-w-2xl">{d.home.text}</p>
    </section>
    <Suspense fallback={<div className="mx-auto mt-8 h-64 max-w-6xl animate-pulse rounded-xl bg-surface" />}>
      <AuctionList lang={lang} />
    </Suspense>
    </>
  );
}
