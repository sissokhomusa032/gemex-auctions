import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Countdown } from "@/components/auctions/countdown";
import { Gallery } from "@/components/auctions/gallery";
import { ViewerRoom } from "@/components/live/viewer-room";
import { Ranking } from "@/components/live/ranking";
import { getDictionary } from "@/lib/i18n";
import { isAdmin } from "@/lib/admin";
import { logAdminJoin } from "@/lib/admin-live";
import { isAuctioneer } from "@/lib/auctions";
import { liveSession } from "@/lib/live";
import { listLots } from "@/lib/lots";
import { listAuctionMedia } from "@/lib/media";
import { getPublic, isSubscribed, subscribe, unsubscribe } from "@/lib/public";
import { Share } from "@/components/auctions/share";
import { planReminders } from "@/lib/mail-queue";
import { inviteByEmail } from "./invite-actions";
import { auctionCategory, markPresent } from "@/lib/room";
import { getUser } from "@/lib/session";
import { siteUrl } from "@/lib/site";
import { SafeImage } from "@/components/ui/safe-image";

// Title, description, canonical link and preview picture for search engines and WhatsApp.
export async function generateMetadata({ params }: PageProps<"/[lang]/auctions/[id]">): Promise<Metadata> {
  await connection();
  const { lang, id } = await params;
  const auction = /^\d+$/.test(id) ? await getPublic(Number(id)) : null;
  if (!auction) return {};
  const path = `/${lang}/auctions/${auction.id}`;
  const title = auction.title;
  const description = auction.description.replace(/\s+/g, " ").slice(0, 160);
  return {
    metadataBase: new URL(siteUrl()),
    title,
    description,
    alternates: { canonical: path, languages: { en: `/en/auctions/${auction.id}`, sw: `/sw/auctions/${auction.id}`, zh: `/zh/auctions/${auction.id}` } },
    openGraph: { title, description, url: path, images: [auction.bannerId ? `/api/media/${auction.bannerId}` : "/api/brand/logo"] },
  };
}

async function Details({ params, searchParams }: { params: PageProps<"/[lang]/auctions/[id]">["params"]; searchParams: Promise<{ session?: string | string[] }> }) {
  await connection();
  const { lang, id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const [user, asked] = await Promise.all([getUser(), searchParams]);
  const auction = await getPublic(Number(id), user?.id);
  if (!auction) notFound();
  const path = `/${lang}/auctions/${auction.id}`;
  const broadcast = await liveSession(auction.id);
  // Join Live must bind to this auction's current broadcast, never another session.
  const requested = typeof asked.session === "string" ? asked.session : undefined;
  if (requested !== undefined && (!/^\d+$/.test(requested) || Number(requested) !== broadcast?.id)) redirect(path);
  // The auctioneer previewing this page must not be counted as a viewer.
  const autoJoin = user ? !(await isAuctioneer(user.id)) : false;
  // A signed-in visit during a broadcast is attendance, even if they never press anything.
  if (user && broadcast && autoJoin) {
    await markPresent(broadcast.id, user.id).catch(() => {});
    if (await isAdmin(user.id)) await logAdminJoin(broadcast.id, user.id);
  }

  const d = getDictionary(lang);
  const t = d.public;
  const w = ({
    en: { remind: "Notify Me", set: "You will get email reminders", stop: "Cancel reminders", note: "Email 3 days before, 1 day before and when the auction goes live." },
    sw: { remind: "Nijulishe", set: "Utapata vikumbusho kwa barua pepe", stop: "Acha vikumbusho", note: "Barua pepe siku 3 kabla, siku 1 kabla na mnada ukiwa mubashara." },
    zh: { remind: "提醒我", set: "您将收到邮件提醒", stop: "取消提醒", note: "开拍前 3 天、前 1 天及直播开始时发送邮件。" },
  } as const)[lang as "en" | "sw" | "zh"];
  const login = `/${lang}/login?next=${encodeURIComponent(path)}`;
  const upcoming = auction.published && auction.startsAt > new Date();
  const reminded = user && upcoming ? await isSubscribed(user.id, auction.id) : false;
  const [media, lots, category] = await Promise.all([listAuctionMedia(auction.id), listLots(auction.id, lang), auctionCategory(auction.id, lang)]);
  const date = new Intl.DateTimeFormat(lang, { dateStyle: "full", timeStyle: "short", timeZone: "Africa/Dar_es_Salaam" });
  const money = new Intl.NumberFormat(lang, { style: "currency", currency: "TZS", maximumFractionDigits: 0 });

  return (
    <>
      {!auction.published && <p className="mb-4 rounded-lg bg-surface px-4 py-3 font-semibold text-danger">{d.lots.draftPreview}</p>}
      {auction.bannerId && (
        <SafeImage src={`/api/media/${auction.bannerId}`} alt={auction.title} className="aspect-[16/9] w-full rounded-3xl object-cover sm:aspect-[16/7]" />
      )}
      <div className="mt-6 rounded-2xl border border-border border-t-4 border-t-primary bg-surface p-6 sm:p-8">
      <h1 className="break-words font-display text-3xl leading-tight sm:text-5xl">{auction.title}</h1>
      <p className="mt-3 font-semibold">{date.format(auction.startsAt)}</p>
      <p className="text-muted">{auction.location}</p>
      <div className="mt-4"><Countdown start={auction.startsAt.getTime()} end={auction.endsAt.getTime()} t={t} /></div>
      {upcoming && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          {reminded ? (
            <form className="flex flex-wrap items-center gap-3" action={async () => {
              "use server";
              const current = await getUser();
              if (current) await unsubscribe(current.id, auction.id);
              redirect(path);
            }}>
              <p className="font-semibold text-success">✓ {w.set}</p>
              <button type="submit" className="nav-link">{w.stop}</button>
            </form>
          ) : user ? (
            <form action={async () => {
              "use server";
              const current = await getUser();
              if (current) {
                await subscribe(current.id, auction.id, lang);
                await planReminders();
              }
              redirect(path);
            }}>
              <button type="submit" className="btn">{w.remind}</button>
            </form>
          ) : <Link href={login} className="btn">{w.remind}</Link>}
          <p className="w-full text-sm text-muted">{w.note}</p>
        </div>
      )}
      </div>
      {auction.published && (
        <Share lang={lang} title={auction.title} url={`${siteUrl()}${path}`}
          loginHref={user ? null : login} canInvite={upcoming || auction.live} invite={inviteByEmail.bind(null, auction.id, lang)} />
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

      <h2 className="mt-14 border-b border-border pb-3 font-display text-3xl">{d.lots.title} ({lots.length})</h2>
      {lots.length === 0 && <p className="mt-4 rounded-2xl bg-surface p-8 text-center text-muted">{d.lots.empty}</p>}
      <ul className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {lots.map((lot, index) => (
          <li key={lot.id} className="overflow-hidden rounded-2xl border border-border transition hover:-translate-y-1 hover:shadow-xl">
            <Link href={`/${lang}/auctions/${auction.id}/lots/${lot.id}`} className="flex h-full flex-col">
              <div className="relative aspect-[4/3] bg-surface">
                <span className="absolute left-3 top-3 rounded-md bg-inverse px-2.5 py-1 text-sm font-bold text-on-inverse">#{index + 1}</span>
                <SafeImage src={lot.imageId ? `/api/media/${lot.imageId}` : undefined} loading="lazy" className="h-full w-full object-cover" />
              </div>
              <div className="flex flex-1 flex-col gap-2 p-4">
                <p className="text-sm text-muted">{lot.category}</p>
                <h3 className="break-words font-display text-xl">{lot.name}</h3>
                <p className="line-clamp-3 break-words text-sm text-muted">{lot.description}</p>
                <p className="mt-auto border-t border-border pt-3 text-lg font-bold text-primary-strong">{t.price}: {money.format(lot.startingPrice)}</p>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

export default function AuctionDetailsPage({ params, searchParams }: PageProps<"/[lang]/auctions/[id]">) {
  return (
    <section className="mx-auto max-w-5xl">
      <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-surface" />}>
        <Details params={params} searchParams={searchParams} />
      </Suspense>
    </section>
  );
}
