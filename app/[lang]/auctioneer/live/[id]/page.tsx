import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { ControlRoom } from "@/components/auctioneer/control-room";
import { LotPresenter } from "@/components/auctioneer/lot-presenter";
import { getAuctioneer } from "@/lib/auctions";
import { getDictionary } from "@/lib/i18n";
import { getSession } from "@/lib/live";
import { listLots } from "@/lib/lots";
import { presenterStage } from "@/lib/stage";

async function Room({ params }: { params: Promise<{ lang: string; id: string }> }) {
  await connection();
  const { lang, id } = await params;
  const user = await getAuctioneer();
  if (!user) redirect(`/${lang}/login?next=/${lang}/auctioneer/live/${id}`);
  const session = Number.isSafeInteger(Number(id)) ? await getSession(Number(id), user.id) : null;
  if (!session) notFound();
  const stage = await presenterStage(session.id, user.id);
  const lots = stage ? await listLots(stage.auctionId, lang) : [];
  const t = getDictionary(lang).studio;

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div>
        <h1 className="break-words font-display text-2xl">{session.title}</h1>
        <p className="text-muted">{session.location}</p>
      </div>
      <ControlRoom sessionId={session.id} initial={session.status} t={t} />
      <LotPresenter sessionId={session.id} lots={lots.map(({ id, name }) => ({ id, name }))} initial={stage?.lotId ?? null} t={t} />
      <Link href={`/${lang}/auctioneer/auctions`} className="nav-link inline-block">{t.back}</Link>
    </div>
  );
}

export default function LivePage({ params }: PageProps<"/[lang]/auctioneer/live/[id]">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-background" />}>
      <Room params={params} />
    </Suspense>
  );
}
