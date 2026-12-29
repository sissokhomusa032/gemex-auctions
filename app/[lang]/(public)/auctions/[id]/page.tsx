import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Countdown } from "@/components/auctions/countdown";
import { Gallery } from "@/components/auctions/gallery";
import { ViewerRoom } from "@/components/live/viewer-room";
import { Ranking } from "@/components/live/ranking";
import { getDictionary } from "@/lib/i18n";
import { isAuctioneer } from "@/lib/auctions";
import { liveSession } from "@/lib/live";
import { listLots } from "@/lib/lots";
import { listAuctionMedia } from "@/lib/media";
import { getPublic, isSubscribed, subscribe } from "@/lib/public";
import { auctionCategory, markPresent } from "@/lib/room";
import { getUser } from "@/lib/session";

async function Details({ params }: { params: PageProps<"/[lang]/auctions/[id]">["params"] }) {
  await connection();
  const { lang, id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const user = await getUser();
  const auction = await getPublic(Number(id), user?.id);
  if (!auction) notFound();
  const broadcast = await liveSession(auction.id);
  // The auctioneer previewing this page must not be counted as a viewer.
  const autoJoin = user ? !(await isAuctioneer(user.id)) : false;
  // A signed-in visit during a broadcast is attendance, even if they never press anything.
  if (user && broadcast && autoJoin) await markPresent(broadcast.id, user.id).catch(() => {});

  const d = getDictionary(lang);
  const t = d.public;
  const w = ({
    en: { remind: "Remind me by email", set: "Reminder set", invite: "Invite on WhatsApp", sms: "Invite by SMS" },
    sw: { remind: "Nikumbushe kwa barua pepe", set: "Kumbusho limewekwa", invite: "Alika kwa WhatsApp", sms: "Alika kwa SMS" },
    zh: { remind: "邮件提醒我", set: "已设置提醒", invite: "通过 WhatsApp 邀请", sms: "通过短信邀请" },
  } as const)[lang as "en" | "sw" | "zh"];
  const path = `/${lang}/auctions/${auction.id}`;
  const invite = encodeURIComponent(`${auction.title} ${process.env.APP_URL ?? ""}${path}`);
  const upcoming = auction.published && auction.startsAt > new Date();
  const reminded = user && upcoming ? await isSubscribed(user.id, auction.id) : false;
  const [media, lots, category] = await Promise.all([listAuctionMedia(auction.id), listLots(auction.id, lang), auctionCategory(auction.id, lang)]);
  const date = new Intl.DateTimeFormat(lang, { dateStyle: "full", timeStyle: "short", timeZone: "Africa/Dar_es_Salaam" });
  const money = new Intl.NumberFormat(lang, { style: "currency", currency: "TZS", maximumFractionDigits: 0 });

  return (
    <>
      {!auction.published && <p className="mb-4 rounded-lg bg-surface px-4 py-3 font-semibold text-danger">{d.lots.draftPreview}</p>}
      {auction.bannerId && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/media/${auction.bannerId}`} alt={auction.title} className="aspect-[16/9] w-full rounded-3xl object-cover sm:aspect-[16/7]" />
      )}
      <h1 className="mt-6 break-words font-display text-4xl">{auction.title}</h1>
      <p className="mt-2 text-muted">{date.format(auction.startsAt)} · {auction.location}</p>
      <div className="mt-3"><Countdown start={auction.startsAt.getTime()} end={auction.endsAt.getTime()} t={t} /></div>
      {auction.published && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          {upcoming && (reminded ? <p className="font-semibold text-success">✓ {w.set}</p> : user ? (
            <form action={async () => {
              "use server";
              const current = await getUser();
              if (current) await subscribe(current.id, auction.id, lang);
              redirect(path);
            }}>
              <button type="submit" className="btn">{w.remind}</button>
            </form>
          ) : <Link href={`/${lang}/login?next=${encodeURIComponent(path)}`} className="btn">{w.remind}</Link>)}
          <a href={`https://wa.me/?text=${invite}`} target="_blank" rel="noreferrer" className="nav-link">{w.invite}</a>
          <a href={`sms:?body=${invite}`} className="nav-link">{w.sms}</a>
        </div>
      )}
      {broadcast && !user && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-danger p-4">
          <p className="font-semibold text-danger">{d.room.broadcastingNow}</p>
          <Link href={`/${lang}/login?next=${encodeURIComponent(`/${lang}/auctions/${auction.id}`)}`} className="btn">{d.room.signInToWatch}</Link>
        </div>
      )}
      {user && (
        <ViewerRoom auctionId={auction.id} userId={user.id} lang={lang} autoJoin={autoJoin} t={d.studio} r={d.room}
          auction={{ title: auction.title, location: auction.location, description: auction.description, date: date.format(auction.startsAt), category, bannerId: auction.bannerId, published: auction.published }} />
      )}
      <p className="mt-5 whitespace-pre-line break-words">{auction.description}</p>
      {user && <Ranking auctionId={auction.id} lang={lang} />}
      <Gallery items={media} title={auction.title} />

      <h2 className="mt-12 font-display text-3xl">{d.lots.title} ({lots.length})</h2>
      {lots.length === 0 && <p className="mt-4 rounded-2xl bg-surface p-8 text-center text-muted">{d.lots.empty}</p>}
      <ul className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {lots.map((lot) => (
          <li key={lot.id} className="overflow-hidden rounded-2xl border border-border transition hover:-translate-y-1 hover:shadow-xl">
            <Link href={`/${lang}/auctions/${auction.id}/lots/${lot.id}`} className="flex h-full flex-col">
              <div className="aspect-square bg-surface">
                {lot.imageId && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/api/media/${lot.imageId}`} alt="" loading="lazy" className="h-full w-full object-cover" />
                )}
              </div>
              <div className="space-y-2 p-4">
                <p className="text-xs font-bold uppercase tracking-wider text-muted">{lot.category}</p>
                <h3 className="break-words font-display text-xl">{lot.name}</h3>
                <p className="line-clamp-3 break-words text-sm text-muted">{lot.description}</p>
                <p className="font-semibold text-primary-strong">{t.price}: {money.format(lot.startingPrice)}</p>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

export default function AuctionDetailsPage({ params }: PageProps<"/[lang]/auctions/[id]">) {
  return (
    <section className="mx-auto max-w-5xl">
      <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-surface" />}>
        <Details params={params} />
      </Suspense>
    </section>
  );
}
