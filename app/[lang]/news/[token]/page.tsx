import type { RowDataPacket } from "mysql2/promise";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getPool } from "@/lib/db";
import { isLocale } from "@/lib/i18n";
import { tokenId, validToken } from "@/lib/links";

const reasons = ["many", "irrelevant", "never", "other"] as const;
const words = {
  en: { title: "Stop new auction emails", why: "Why are you leaving?", more: "Tell us more (optional)", stop: "Unsubscribe", done: "You are unsubscribed. We will not email you about new auctions.", back: "Subscribe again", note: "Reminders you asked for and winner emails are not affected.", reasons: { many: "Too many emails", irrelevant: "The auctions do not interest me", never: "I did not ask for these emails", other: "Another reason" } },
  sw: { title: "Acha barua za minada mipya", why: "Kwa nini unaondoka?", more: "Tueleze zaidi (si lazima)", stop: "Jiondoe", done: "Umejiondoa. Hatutakutumia barua kuhusu minada mipya.", back: "Jiunge tena", note: "Vikumbusho ulivyoomba na barua za ushindi haziathiriki.", reasons: { many: "Barua ni nyingi mno", irrelevant: "Minada hainivutii", never: "Sikuomba barua hizi", other: "Sababu nyingine" } },
  zh: { title: "停止接收新拍卖邮件", why: "您为什么退订？", more: "补充说明（选填）", stop: "退订", done: "您已退订，我们不会再向您发送新拍卖邮件。", back: "重新订阅", note: "您订阅的提醒和中标邮件不受影响。", reasons: { many: "邮件太多", irrelevant: "对拍卖内容不感兴趣", never: "我没有订阅这些邮件", other: "其他原因" } },
};

const userOf = (token: string) => (validToken("news", token) ? tokenId(token) : null);

async function change(lang: string, token: string, form: FormData) {
  "use server";
  const userId = userOf(token);
  if (!userId) return;
  if (form.get("back")) await getPool().execute("DELETE FROM email_optouts WHERE user_id = ?", [userId]);
  else {
    const reason = String(form.get("reason"));
    await getPool().execute(
      `INSERT INTO email_optouts (user_id, reason, feedback) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE reason = VALUES(reason), feedback = VALUES(feedback)`,
      [userId, (reasons as readonly string[]).includes(reason) ? reason : "other", String(form.get("feedback") ?? "").trim().slice(0, 500) || null]);
  }
  redirect(`/${isLocale(lang) ? lang : "en"}/news/${token}`);
}

async function Preferences({ params }: { params: Promise<{ lang: string; token: string }> }) {
  await connection();
  const { lang, token } = await params;
  const userId = userOf(token);
  if (!userId || !isLocale(lang)) notFound();
  const w = words[lang];
  const [rows] = await getPool().execute<RowDataPacket[]>("SELECT user_id FROM email_optouts WHERE user_id = ?", [userId]);
  return (
    <form action={change.bind(null, lang, token)} className="mx-auto grid max-w-md gap-4 rounded-2xl border border-border bg-background p-6">
      <h1 className="font-display text-2xl">{w.title}</h1>
      {rows.length ? (
        <>
          <p>{w.done}</p>
          <button type="submit" name="back" value="1" className="btn justify-self-start">{w.back}</button>
        </>
      ) : (
        <>
          <p className="text-sm text-muted">{w.note}</p>
          <fieldset className="grid gap-2">
            <legend className="mb-2 font-semibold">{w.why}</legend>
            {reasons.map((r) => <label key={r} className="flex items-center gap-2"><input type="radio" name="reason" value={r} required />{w.reasons[r]}</label>)}
          </fieldset>
          <label className="grid gap-1 text-sm">{w.more}<textarea name="feedback" rows={3} maxLength={500} className="rounded-lg border border-border bg-background px-3 py-2" /></label>
          <button type="submit" className="btn justify-self-start">{w.stop}</button>
        </>
      )}
    </form>
  );
}

export default function NewsPage({ params }: { params: Promise<{ lang: string; token: string }> }) {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-xl bg-background" />}>
      <Preferences params={params} />
    </Suspense>
  );
}
