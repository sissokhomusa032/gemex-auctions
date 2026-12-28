import Link from "next/link";
import { connection } from "next/server";
import { Countdown } from "@/components/auctions/countdown";
import { getDictionary } from "@/lib/i18n";
import { listPublic } from "@/lib/public";

export async function AuctionList({ lang }: { lang: string }) {
  await connection();
  const d = getDictionary(lang);
  const t = d.public;
  const auctions = await listPublic();
  const zone = "Africa/Dar_es_Salaam";
  const date = new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short", timeZone: zone });
  const day = new Intl.DateTimeFormat(lang, { day: "numeric", timeZone: zone });
  const month = new Intl.DateTimeFormat(lang, { month: "short", timeZone: zone });

  return (
    <div className="mx-auto mt-8 max-w-6xl">
      <h2 className="font-display text-2xl">{t.title}</h2>
      {auctions.length === 0 && <p className="mt-4 rounded-xl bg-surface p-8 text-center text-muted">{t.empty}</p>}
      <ul className="mt-4 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {auctions.map((a) => (
          <li key={a.id} className={`overflow-hidden rounded-xl border bg-background transition hover:shadow-lg ${a.live ? "border-2 border-danger sm:col-span-2 lg:col-span-3" : "border-border hover:border-primary-strong"}`}>
            <Link href={`/${lang}/auctions/${a.id}`} className="flex h-full flex-col">
              <div className="hero aspect-[16/9]">
                {a.bannerId && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/api/media/${a.bannerId}`} alt="" className="h-full w-full object-cover" />
                )}
              </div>
              {a.live && <p className="bg-danger px-4 py-2 font-bold text-on-primary">● {d.room.broadcastingNow}</p>}
              <div className="flex gap-4 p-4">
                <div aria-hidden="true" className="h-fit w-14 shrink-0 rounded-lg bg-surface py-2 text-center text-primary-strong">
                  <p className="text-2xl font-bold leading-none">{day.format(a.startsAt)}</p>
                  <p className="mt-1 text-sm">{month.format(a.startsAt)}</p>
                </div>
                <div className="min-w-0 space-y-1">
                  <h3 className="line-clamp-2 break-words text-lg font-bold leading-snug">{a.title}</h3>
                  <p className="text-sm text-muted">{date.format(a.startsAt)}</p>
                  <p className="break-words text-sm text-muted">{a.location}</p>
                  <p className="text-sm font-semibold">{d.lots.count}: {a.lots}</p>
                </div>
              </div>
              <div className="mt-auto border-t border-border px-4 py-3">
                <Countdown start={a.startsAt.getTime()} end={a.endsAt.getTime()} t={t} />
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
