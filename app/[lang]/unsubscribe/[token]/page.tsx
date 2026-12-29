import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getPool } from "@/lib/db";
import { toLang } from "@/lib/email-templates";
import { tokenId, validToken } from "@/lib/links";
import { unsubscribeById } from "@/lib/public";

export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

const text = {
  en: { ask: "Stop these emails?", button: "Yes, stop them", done: "Done. You will not get these emails again.", bad: "This link is not valid." },
  sw: { ask: "Uache barua hizi?", button: "Ndiyo, ziache", done: "Imekamilika. Hutapata barua hizi tena.", bad: "Kiungo hiki si sahihi." },
  zh: { ask: "停止接收这些邮件？", button: "确认停止", done: "已完成，您将不再收到这些邮件。", bad: "链接无效。" },
};

type Props = { params: Promise<{ lang: string; token: string }>; searchParams: Promise<{ invite?: string; done?: string }> };

async function Stop({ params, searchParams }: Props) {
  await connection();
  const { lang: raw, token } = await params;
  const { invite, done } = await searchParams;
  const lang = toLang(raw), t = text[lang];
  const kind = invite ? "invite" : "unsub";
  if (!validToken(kind, token)) return <p>{t.bad}</p>;
  if (done) return <p role="status">{t.done}</p>;

  // Only the button changes anything, so email scanners that open links do not unsubscribe people.
  return (
    <form className="grid justify-items-center gap-4" action={async () => {
      "use server";
      if (!validToken(kind, token)) return;
      const id = tokenId(token)!;
      if (kind === "unsub") await unsubscribeById(id);
      else await getPool().execute("UPDATE auction_invitations SET declined_at = COALESCE(declined_at, UTC_TIMESTAMP()) WHERE id = ?", [id]);
      redirect(`/${lang}/unsubscribe/${token}?done=1${kind === "invite" ? "&invite=1" : ""}`);
    }}>
      <h1 className="font-display text-2xl">{t.ask}</h1>
      <button type="submit" className="btn">{t.button}</button>
    </form>
  );
}

export default function UnsubscribePage(props: Props) {
  return (
    <section className="mx-auto max-w-md py-10 text-center">
      <Suspense fallback={<div className="h-32 animate-pulse rounded-xl bg-surface" />}>
        <Stop {...props} />
      </Suspense>
    </section>
  );
}
