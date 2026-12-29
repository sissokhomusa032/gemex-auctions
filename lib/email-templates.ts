import "server-only";
import type { Win } from "./winners";

export type MailType = "r3" | "r1" | "live" | "changed" | "cancelled" | "winner" | "invite";
export type Lang = "en" | "sw" | "zh";
export const toLang = (value: unknown): Lang => (value === "sw" || value === "zh" ? value : "en");

type Words = { subject: Record<MailType, string>; intro: Record<MailType, string> } & Record<
  "view" | "date" | "place" | "lot" | "item" | "amount" | "payment" | "collection" | "contact" | "later" | "stop" | "hello" | "private", string>;

export const words: Record<Lang, Words> = {
  en: {
    subject: { r3: "In 3 days", r1: "Tomorrow", live: "Live now", changed: "New date", cancelled: "Cancelled", winner: "Congratulations, you won", invite: "You are invited" },
    intro: {
      r3: "This auction starts in three days.", r1: "This auction starts in one day.", live: "The auction is now live. Join the room to watch and bid.",
      changed: "The date or time of this auction has changed. The new schedule is below.", cancelled: "This auction has been cancelled.",
      winner: "Congratulations! Your winning bid has been confirmed.", invite: "has invited you to this auction.",
    },
    view: "View auction", date: "Date and time", place: "Location", lot: "Lot number", item: "Item", amount: "Winning amount",
    payment: "Payment instructions", collection: "Collection or delivery", contact: "Contact", later: "The auctioneer will contact you with these details.",
    stop: "Stop these emails", hello: "Hello", private: "This link is private. Do not forward this email.",
  },
  sw: {
    subject: { r3: "Siku 3 zimebaki", r1: "Kesho", live: "Uko hewani sasa", changed: "Tarehe mpya", cancelled: "Umefutwa", winner: "Hongera, umeshinda", invite: "Umealikwa" },
    intro: {
      r3: "Mnada huu unaanza baada ya siku tatu.", r1: "Mnada huu unaanza baada ya siku moja.", live: "Mnada uko mubashara sasa. Ingia utazame na uweke dau.",
      changed: "Tarehe au saa ya mnada huu imebadilika. Ratiba mpya iko hapa chini.", cancelled: "Mnada huu umefutwa.",
      winner: "Hongera! Dau lako la ushindi limethibitishwa.", invite: "amekualika kwenye mnada huu.",
    },
    view: "Angalia mnada", date: "Tarehe na saa", place: "Mahali", lot: "Namba ya loti", item: "Bidhaa", amount: "Kiasi cha ushindi",
    payment: "Maelekezo ya malipo", collection: "Kuchukua au kuletewa", contact: "Mawasiliano", later: "Dalali atawasiliana nawe kuhusu maelezo haya.",
    stop: "Acha barua hizi", hello: "Habari", private: "Kiungo hiki ni cha siri. Usitume barua hii kwa mtu mwingine.",
  },
  zh: {
    subject: { r3: "还有 3 天", r1: "明天开拍", live: "正在直播", changed: "时间变更", cancelled: "已取消", winner: "恭喜您中标", invite: "邀请函" },
    intro: {
      r3: "本场拍卖将在三天后开始。", r1: "本场拍卖将在一天后开始。", live: "拍卖正在直播，欢迎进入观看和出价。",
      changed: "本场拍卖的时间已变更，新的安排如下。", cancelled: "本场拍卖已取消。",
      winner: "恭喜！您的中标出价已确认。", invite: "邀请您参加本场拍卖。",
    },
    view: "查看拍卖", date: "日期和时间", place: "地点", lot: "拍品编号", item: "拍品", amount: "成交金额",
    payment: "付款说明", collection: "自取或配送", contact: "联系方式", later: "拍卖师将与您联系告知详情。",
    stop: "停止接收", hello: "您好", private: "此链接为私密链接，请勿转发本邮件。",
  },
};

const escape = (value: string) => value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
export const formatDate = (value: Date, lang: Lang) =>
  new Intl.DateTimeFormat(lang, { dateStyle: "full", timeStyle: "short", timeZone: "Africa/Dar_es_Salaam" }).format(value);

export function buildEmail(input: {
  type: MailType; lang: Lang; title: string; startsAt: Date; location: string; url: string; base: string;
  stopUrl?: string; inviter?: string; win?: Win; amount?: string;
}) {
  const t = words[input.lang];
  const { type, win } = input;
  const intro = type === "invite" ? `${input.inviter ?? ""} ${t.intro.invite}`.trim() : t.intro[type];
  const rows: [string, string][] = [[t.date, formatDate(input.startsAt, input.lang)], [t.place, input.location]];
  const blocks: [string, string][] = [];
  if (win) {
    rows.push([t.lot, win.lotNumber], [t.item, win.item], [t.amount, input.amount ?? win.amount]);
    if (win.description) blocks.push([t.item, win.description]);
    blocks.push([t.payment, win.payment || t.later], [t.collection, win.collection || t.later], [t.contact, win.contact]);
  }
  const subject = `${t.subject[type]}: ${input.title}`.replace(/[\r\n]+/g, " ");
  const greeting = win ? `${t.hello} ${win.winnerName},` : "";

  const text = [greeting, intro, input.title, ...rows.map(([k, v]) => `${k}: ${v}`), ...blocks.map(([k, v]) => `${k}:\n${v}`),
    `${t.view}: ${input.url}`, win ? t.private : "", input.stopUrl ? `${t.stop}: ${input.stopUrl}` : ""].filter(Boolean).join("\n\n");

  const images = (win?.images ?? []).map((id) =>
    `<img src="${escape(`${input.base}/api/media/${id}`)}" alt="${escape(win!.item)}" width="160" style="max-width:100%;border-radius:8px;margin:0 8px 8px 0">`).join("");

  const html = `<!doctype html><html lang="${input.lang}"><body style="margin:0;background:#f3f4f2;font-family:Arial,sans-serif;color:#1c2523">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden">
<tr><td style="background:#0f3d34;color:#ffffff;padding:20px 24px;font-size:20px;font-weight:bold">GemEx Auctions</td></tr>
<tr><td style="padding:24px">
${greeting ? `<p style="margin:0 0 8px">${escape(greeting)}</p>` : ""}
<p style="margin:0 0 16px;font-size:16px">${escape(intro)}</p>
<h1 style="margin:0 0 16px;font-size:22px">${escape(input.title)}</h1>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows.map(([k, v]) =>
    `<tr><td style="padding:6px 0;color:#5d6a66;font-size:13px;width:40%">${escape(k)}</td><td style="padding:6px 0;font-weight:bold">${escape(v)}</td></tr>`).join("")}</table>
${images ? `<div style="margin-top:16px">${images}</div>` : ""}
${blocks.map(([k, v]) => `<h2 style="margin:20px 0 4px;font-size:15px">${escape(k)}</h2><p style="margin:0;white-space:pre-line">${escape(v)}</p>`).join("")}
<p style="margin:24px 0 0"><a href="${escape(input.url)}" style="display:inline-block;background:#0f3d34;color:#ffffff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:bold">${escape(t.view)}</a></p>
${win ? `<p style="margin:16px 0 0;font-size:12px;color:#5d6a66">${escape(t.private)}</p>` : ""}
${input.stopUrl ? `<p style="margin:16px 0 0;font-size:12px"><a href="${escape(input.stopUrl)}" style="color:#5d6a66">${escape(t.stop)}</a></p>` : ""}
</td></tr></table></td></tr></table></body></html>`;

  return { subject, text, html };
}
