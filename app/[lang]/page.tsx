import { Suspense } from "react";
import Link from "next/link";
import { AuctionList } from "@/components/auctions/auction-list";
import { ToDashboard } from "@/components/auth/to-dashboard";
import { getDictionary } from "@/lib/i18n";

export default async function Home({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  const d = getDictionary(lang);
  const w = ({
    en: { browse: "Browse auctions", join: "Register to bid", steps: [["Create your account", "Register and sign in before the auction starts."], ["Choose your lots", "Look through the photos and details, then tap Notify Me for reminders."], ["Bid live", "Join the broadcast at the start time and place your bids."]] },
    sw: { browse: "Angalia minada", join: "Jisajili ili kunadi", steps: [["Fungua akaunti", "Jisajili na uingie kabla mnada haujaanza."], ["Chagua bidhaa", "Angalia picha na maelezo, kisha bonyeza Nijulishe upate vikumbusho."], ["Nadi mubashara", "Jiunge na matangazo mnada unapoanza na uweke dau lako."]] },
    zh: { browse: "浏览拍卖", join: "注册竞拍", steps: [["创建账户", "请在拍卖开始前注册并登录。"], ["挑选拍品", "查看图片和详情，点击“提醒我”接收提醒。"], ["直播竞价", "开拍时进入直播间出价。"]] },
  } as const)[lang as "en" | "sw" | "zh"];
  return (
    <>
    <Suspense>
      <ToDashboard lang={lang} />
    </Suspense>
    <section className="hero mx-auto -mt-6 max-w-6xl rounded-3xl px-6 py-14 sm:px-12 sm:py-20">
      <h1 className="max-w-3xl font-display text-4xl leading-tight sm:text-6xl">{d.home.title}</h1>
      <p className="mt-4 max-w-2xl text-lg">{d.home.text}</p>
      <div className="mt-8 flex flex-wrap gap-4">
        <a href="#auctions" className="rounded-lg bg-background px-6 py-3 font-semibold text-inverse hover:bg-tint">{w.browse}</a>
        <Link href={`/${lang}/register`} className="rounded-lg border border-on-inverse px-6 py-3 font-semibold hover:bg-on-inverse/10">{w.join}</Link>
      </div>
    </section>
    <ol className="mx-auto mt-10 grid max-w-6xl gap-8 sm:grid-cols-3">
      {w.steps.map(([title, text], i) => (
        <li key={title} className="border-t-2 border-primary pt-4">
          <h2 className="font-display text-xl">{i + 1}. {title}</h2>
          <p className="mt-2 text-muted">{text}</p>
        </li>
      ))}
    </ol>
    <div id="auctions" className="scroll-mt-24">
    <Suspense fallback={<div className="mx-auto mt-8 h-64 max-w-6xl animate-pulse rounded-xl bg-surface" />}>
      <AuctionList lang={lang} />
    </Suspense>
    </div>
    </>
  );
}
