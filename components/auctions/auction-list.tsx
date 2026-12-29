import Link from "next/link";
import { connection } from "next/server";
import { Countdown } from "@/components/auctions/countdown";
import { ShareButton } from "@/components/auctions/share-button";
import { SafeImage } from "@/components/ui/safe-image";
import { getDictionary } from "@/lib/i18n";
import { listPublic } from "@/lib/public";
import { siteUrl } from "@/lib/site";

const words = {
  en: { live: "Live now", week: "This week", month: "Later this month", next: "Next month", ended: "Ended" },
  sw: { live: "Mubashara sasa", week: "Wiki hii", month: "Baadaye mwezi huu", next: "Mwezi ujao", ended: "Imekwisha" },
  zh: { live: "正在直播", week: "本周", month: "本月稍后", next: "下个月", ended: "已结束" },
} as const;

type Auction = Awaited<ReturnType<typeof listPublic>>[number];
type Layout = "rows" | "posters" | "agenda";

export async function AuctionList({ lang }: { lang: string }) {
  await connection();
  const d = getDictionary(lang);
  const t = d.public;
  const w = words[lang as keyof typeof words] ?? words.en;
  const auctions = await listPublic();
  const zone = "Africa/Dar_es_Salaam";
  const format = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(lang, { timeZone: zone, ...options });
  const day = format({ day: "numeric" });
  const month = format({ month: "short" });
  const time = format({ weekday: "short", hour: "numeric", minute: "2-digit" });
  const monthYear = format({ month: "long", year: "numeric" });

  // Tanzania is always UTC+3.
  const local = (date: Date) => new Date(date.getTime() + 3 * 3600_000);
  const dayNumber = (date: Date) => Math.floor(local(date).getTime() / 86_400_000);
  const monthNumber = (date: Date) => local(date).getUTCFullYear() * 12 + local(date).getUTCMonth();
  const now = new Date();
  const sunday = dayNumber(now) + ((7 - local(now).getUTCDay()) % 7);

  const sorted = [...auctions].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const open = sorted.filter((a) => a.live || a.endsAt > now);
  const groups = new Map<string, { title: string; layout: Layout; items: Auction[] }>();
  const add = (key: string, title: string, layout: Layout, a: Auction) => {
    const group = groups.get(key) ?? { title, layout, items: [] };
    group.items.push(a);
    groups.set(key, group);
  };
  for (const a of open.filter((x) => x.live)) add("live", w.live, "rows", a);
  for (const a of open.filter((x) => !x.live)) {
    const ahead = monthNumber(a.startsAt) - monthNumber(now);
    if (dayNumber(a.startsAt) <= sunday) add("week", w.week, "rows", a);
    else if (ahead <= 0) add("month", w.month, "posters", a);
    else if (ahead === 1) add("next", w.next, "posters", a);
    else add(`m${monthNumber(a.startsAt)}`, monthYear.format(a.startsAt), "agenda", a);
  }
  for (const a of sorted.filter((x) => !x.live && x.endsAt <= now).reverse()) add("ended", w.ended, "agenda", a);

  const href = (a: Auction) => `/${lang}/auctions/${a.id}`;
  const image = (a: Auction, className: string) => (
    <div className={`hero overflow-hidden ${className}`}>
      <SafeImage src={a.bannerId ? `/api/media/${a.bannerId}` : undefined} loading="lazy" className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />
    </div>
  );
  const share = (a: Auction, className: string) => <ShareButton lang={lang} title={a.title} url={`${siteUrl()}${href(a)}`} className={className} />;
  const countdown = (a: Auction) => <Countdown start={a.startsAt.getTime()} end={a.endsAt.getTime()} t={t} />;

  return (
    <div className="mx-auto -mt-6 max-w-6xl">
      <h1 className="font-display text-3xl sm:text-4xl">{t.title}</h1>
      {auctions.length === 0 && <p className="mt-4 rounded-xl bg-surface p-8 text-center text-muted">{t.empty}</p>}
      {groups.size > 1 && (
        <nav className="mt-4 flex gap-2 overflow-x-auto pb-2">
          {[...groups].map(([key, g]) => (
            <a key={key} href={`#${key}`} className="shrink-0 rounded-full border border-border px-4 py-2 text-sm font-semibold hover:border-primary-strong hover:bg-tint">
              {g.title} <span className="text-muted">({g.items.length})</span>
            </a>
          ))}
        </nav>
      )}

      {[...groups].map(([key, g]) => (
        <section key={key} id={key} className="mt-10 scroll-mt-24">
          <h2 className={`border-b-2 pb-2 font-display text-2xl ${key === "live" ? "border-danger text-danger" : "border-foreground"}`}>{g.title}</h2>

          {g.layout === "rows" && (
            <ul className="divide-y divide-border">
              {g.items.map((a) => (
                <li key={a.id} className="relative">
                  {share(a, "absolute right-2 top-7 z-10")}
                  <Link href={href(a)} className="group grid gap-4 py-5 sm:grid-cols-[18rem_1fr_auto] sm:items-center sm:gap-6">
                    {image(a, "aspect-[16/9] rounded-lg")}
                    <div className="min-w-0">
                      <p className="font-semibold text-primary-strong">{day.format(a.startsAt)} {month.format(a.startsAt)}, {time.format(a.startsAt)}</p>
                      <h3 className="mt-1 break-words font-display text-2xl group-hover:underline">{a.title}</h3>
                      <p className="mt-1 text-muted">{a.location}</p>
                      <p className="text-sm text-muted">{d.lots.count}: {a.lots}</p>
                    </div>
                    <div>{countdown(a)}</div>
                  </Link>
                </li>
              ))}
            </ul>
          )}

          {g.layout === "posters" && (
            <ul className="mt-5 grid grid-cols-2 gap-x-4 gap-y-8 lg:grid-cols-4">
              {g.items.map((a) => (
                <li key={a.id} className="relative">
                  {share(a, "absolute right-2 top-2 z-10")}
                  <Link href={href(a)} className="group block">
                    <div className="relative">
                      {image(a, "aspect-[4/5] rounded-lg")}
                      <p className="absolute bottom-0 left-0 rounded-tr-lg bg-background px-3 pt-2 text-center">
                        <span className="block text-2xl font-bold leading-none">{day.format(a.startsAt)}</span>
                        <span className="text-sm text-muted">{month.format(a.startsAt)}</span>
                      </p>
                    </div>
                    <h3 className="mt-3 line-clamp-2 break-words font-bold group-hover:underline">{a.title}</h3>
                    <p className="text-sm text-muted">{a.location}</p>
                    <p className="text-sm text-muted">{d.lots.count}: {a.lots}</p>
                  </Link>
                </li>
              ))}
            </ul>
          )}

          {g.layout === "agenda" && (
            <ul className="grid gap-x-10 md:grid-cols-2">
              {g.items.map((a) => (
                <li key={a.id} className="flex items-center gap-3 border-b border-border">
                  <Link href={href(a)} className="group flex min-w-0 flex-1 items-center gap-4 py-3">
                    <p className="w-12 shrink-0 text-center">
                      <span className="block text-2xl font-bold leading-none text-primary-strong">{day.format(a.startsAt)}</span>
                      <span className="text-sm text-muted">{month.format(a.startsAt)}</span>
                    </p>
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate font-bold group-hover:underline">{a.title}</h3>
                      <p className="truncate text-sm text-muted">{time.format(a.startsAt)}, {a.location}. {d.lots.count}: {a.lots}</p>
                    </div>
                    {image(a, "h-14 w-20 shrink-0 rounded-md")}
                  </Link>
                  {share(a, "shrink-0")}
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}
