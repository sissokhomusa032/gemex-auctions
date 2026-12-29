import "server-only";
import type { Win } from "./winners";

export type MailType = "r3" | "r1" | "live" | "changed" | "cancelled" | "winner" | "invite" | "stopped" | "new";
export type Lang = "en" | "sw" | "zh";
export const toLang = (value: unknown): Lang => (value === "sw" || value === "zh" ? value : "en");

type Copy = { subject: string; label: string; heading: string; body: string; button: string };
type Words = { mail: Record<MailType, Copy> } & Record<
  "view" | "date" | "time" | "zone" | "place" | "lot" | "item" | "about" | "amount" | "payment" | "collection" | "contact" | "later"
  | "auction" | "stop" | "hello" | "private" | "before" | "now" | "whySub" | "whyWin" | "whyInvite" | "whyStop" | "whyNew", string>;

// {title} and {name} are replaced when the email is built.
export const words: Record<Lang, Words> = {
  en: {
    mail: {
      new: { subject: "New auction: {title}", label: "New auction", heading: "{title}", body: "A new auction is open for viewing. See the lots and the bidding date below.", button: "View Auction" },
      r3: { subject: "In 3 days: {title}", label: "In three days", heading: "{title}", body: "The auction you asked us to remind you about opens in three days. Take a look at the lots before then.", button: "View Auction" },
      r1: { subject: "Tomorrow: {title}", label: "Starts tomorrow", heading: "{title}", body: "Bidding day is almost here. Check the time below and make sure you can sign in to your account.", button: "View Auction" },
      live: { subject: "Live now: {title}", label: "Live now", heading: "{title}", body: "The auctioneer has started the broadcast. Join now to watch and place your bids.", button: "Join Live Auction" },
      changed: { subject: "New schedule: {title}", label: "Schedule change", heading: "This auction has a new schedule", body: "The date or time of {title} has changed. Your reminders have been moved to the new schedule.", button: "View Auction" },
      cancelled: { subject: "Cancelled: {title}", label: "Cancelled", heading: "This auction will not take place", body: "{title} has been cancelled. No bidding will open and you will get no further reminders for it.", button: "See Other Auctions" },
      winner: { subject: "Congratulations, you won: {title}", label: "Winning bid confirmed", heading: "Congratulations, {name}", body: "The auctioneer has confirmed your bid. The lot is yours, subject to payment as set out below.", button: "View Winning Details" },
      invite: { subject: "{name} invited you: {title}", label: "Invitation", heading: "{title}", body: "{name} thought this auction would interest you and has invited you to take a look.", button: "View Auction" },
      stopped: { subject: "Reminders cancelled: {title}", label: "Reminders cancelled", heading: "Your reminders are off", body: "You will get no further reminders about {title}. You can turn them on again from the auction page.", button: "View Auction" },
    },
    view: "View Auction", auction: "Auction", date: "Date", time: "Time", zone: "East Africa Time", place: "Location", lot: "Lot number", item: "Item", about: "About this item", amount: "Winning amount",
    payment: "Payment instructions", collection: "Collection or delivery", contact: "Contact", later: "The auctioneer will contact you with these details.",
    stop: "Stop these emails", hello: "Hello", private: "This link is private. Please do not forward this email.", before: "Previous schedule", now: "New schedule",
    whySub: "You are receiving this because you asked to be notified about this auction.", whyWin: "You are receiving this because you placed the winning bid.",
    whyInvite: "You are receiving this because a registered GemEx user entered your address.", whyStop: "This confirms a change you made to your reminders.", whyNew: "You are receiving this because you have a GemEx Auctions account.",
  },
  sw: {
    mail: {
      new: { subject: "Mnada mpya: {title}", label: "Mnada mpya", heading: "{title}", body: "Mnada mpya umewekwa. Angalia bidhaa na tarehe ya mnada hapa chini.", button: "Angalia Mnada" },
      r3: { subject: "Siku 3 zimebaki: {title}", label: "Baada ya siku tatu", heading: "{title}", body: "Mnada ulioomba ukumbushwe unafunguliwa baada ya siku tatu. Angalia bidhaa kabla ya siku hiyo.", button: "Angalia Mnada" },
      r1: { subject: "Kesho: {title}", label: "Unaanza kesho", heading: "{title}", body: "Siku ya mnada imekaribia. Angalia saa hapa chini na uhakikishe unaweza kuingia kwenye akaunti yako.", button: "Angalia Mnada" },
      live: { subject: "Uko hewani: {title}", label: "Mubashara sasa", heading: "{title}", body: "Dalali ameanza matangazo. Ingia sasa utazame na uweke dau.", button: "Ingia Mnadani" },
      changed: { subject: "Ratiba mpya: {title}", label: "Ratiba imebadilika", heading: "Mnada huu una ratiba mpya", body: "Tarehe au saa ya {title} imebadilika. Vikumbusho vyako vimehamishiwa ratiba mpya.", button: "Angalia Mnada" },
      cancelled: { subject: "Umefutwa: {title}", label: "Umefutwa", heading: "Mnada huu hautafanyika", body: "{title} umefutwa. Hakutakuwa na madau wala vikumbusho zaidi vya mnada huu.", button: "Angalia Minada Mingine" },
      winner: { subject: "Hongera, umeshinda: {title}", label: "Dau limethibitishwa", heading: "Hongera, {name}", body: "Dalali amethibitisha dau lako. Bidhaa ni yako baada ya malipo kama ilivyoelezwa hapa chini.", button: "Angalia Ushindi" },
      invite: { subject: "{name} amekualika: {title}", label: "Mwaliko", heading: "{title}", body: "{name} anaona mnada huu utakuvutia na amekualika uuangalie.", button: "Angalia Mnada" },
      stopped: { subject: "Vikumbusho vimezimwa: {title}", label: "Vikumbusho vimezimwa", heading: "Vikumbusho vyako vimezimwa", body: "Hutapata vikumbusho zaidi kuhusu {title}. Unaweza kuviwasha tena kwenye ukurasa wa mnada.", button: "Angalia Mnada" },
    },
    view: "Angalia Mnada", auction: "Mnada", date: "Tarehe", time: "Saa", zone: "Saa za Afrika Mashariki", place: "Mahali", lot: "Namba ya loti", item: "Bidhaa", about: "Kuhusu bidhaa", amount: "Kiasi cha ushindi",
    payment: "Maelekezo ya malipo", collection: "Kuchukua au kuletewa", contact: "Mawasiliano", later: "Dalali atawasiliana nawe kuhusu maelezo haya.",
    stop: "Acha barua hizi", hello: "Habari", private: "Kiungo hiki ni cha siri. Tafadhali usitume barua hii kwa mtu mwingine.", before: "Ratiba ya awali", now: "Ratiba mpya",
    whySub: "Umepokea barua hii kwa sababu uliomba kujulishwa kuhusu mnada huu.", whyWin: "Umepokea barua hii kwa sababu umeshinda kwa dau lako.",
    whyInvite: "Umepokea barua hii kwa sababu mtumiaji wa GemEx aliandika anwani yako.", whyStop: "Hii inathibitisha mabadiliko uliyofanya kwenye vikumbusho.", whyNew: "Umepokea barua hii kwa sababu una akaunti ya GemEx Auctions.",
  },
  zh: {
    mail: {
      new: { subject: "新拍卖：{title}", label: "新拍卖", heading: "{title}", body: "新一场拍卖已上线，欢迎查看拍品和拍卖时间。", button: "查看拍卖" },
      r3: { subject: "还有 3 天：{title}", label: "三天后开拍", heading: "{title}", body: "您关注的拍卖将在三天后开始，欢迎提前浏览拍品。", button: "查看拍卖" },
      r1: { subject: "明天开拍：{title}", label: "明天开始", heading: "{title}", body: "拍卖日即将到来。请确认下方时间，并确保您可以登录账户。", button: "查看拍卖" },
      live: { subject: "正在直播：{title}", label: "正在直播", heading: "{title}", body: "拍卖师已开始直播，欢迎进入观看和出价。", button: "进入直播拍卖" },
      changed: { subject: "时间变更：{title}", label: "时间变更", heading: "本场拍卖时间已调整", body: "{title} 的日期或时间已变更，您的提醒已同步更新。", button: "查看拍卖" },
      cancelled: { subject: "已取消：{title}", label: "已取消", heading: "本场拍卖不再举行", body: "{title} 已取消，不会开放出价，也不会再向您发送提醒。", button: "查看其他拍卖" },
      winner: { subject: "恭喜中标：{title}", label: "中标已确认", heading: "恭喜您，{name}", body: "拍卖师已确认您的出价。按下述方式付款后，拍品即归您所有。", button: "查看中标详情" },
      invite: { subject: "{name} 邀请您：{title}", label: "邀请函", heading: "{title}", body: "{name} 认为您会对本场拍卖感兴趣，邀请您前来看看。", button: "查看拍卖" },
      stopped: { subject: "提醒已取消：{title}", label: "提醒已取消", heading: "您的提醒已关闭", body: "您将不会再收到有关 {title} 的提醒。您可随时在拍卖页面重新开启。", button: "查看拍卖" },
    },
    view: "查看拍卖", auction: "拍卖", date: "日期", time: "时间", zone: "东非时间", place: "地点", lot: "拍品编号", item: "拍品", about: "拍品介绍", amount: "成交金额",
    payment: "付款说明", collection: "自取或配送", contact: "联系方式", later: "拍卖师将与您联系告知详情。",
    stop: "停止接收", hello: "您好", private: "此链接为私密链接，请勿转发本邮件。", before: "原定时间", now: "新时间",
    whySub: "您收到此邮件，是因为您订阅了本场拍卖的提醒。", whyWin: "您收到此邮件，是因为您是中标人。",
    whyInvite: "您收到此邮件，是因为一位 GemEx 注册用户填写了您的邮箱。", whyStop: "此邮件确认您对提醒所做的更改。", whyNew: "您收到此邮件，是因为您注册了 GemEx Auctions 账户。",
  },
};

const escape = (value: string) => value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const zone = "Africa/Dar_es_Salaam";
export const formatDate = (value: Date, lang: Lang) =>
  new Intl.DateTimeFormat(lang, { dateStyle: "full", timeStyle: "short", timeZone: zone }).format(value);
const day = (value: Date, lang: Lang) => new Intl.DateTimeFormat(lang, { dateStyle: "full", timeZone: zone }).format(value);
const clock = (value: Date, lang: Lang) => new Intl.DateTimeFormat(lang, { timeStyle: "short", timeZone: zone }).format(value);

// The site's own colours.
const NAVY = "#1f3a4d", BLUE = "#2f6f99", DEEP = "#001e30", MUTED = "#4f6272", LINE = "#dbe7ee", TINT = "#f2f7fa", RED = "#b3261e";
const SERIF = "Marcellus,Georgia,'Times New Roman','Songti SC',serif";
const SANS = "Manrope,Arial,Helvetica,'PingFang SC','Microsoft YaHei',sans-serif";

// Email-safe building blocks: tables and inline styles, so Gmail and Outlook show the same thing.
const table = (inner: string, style = "") =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;${style}">${inner}</table>`;
const row = (inner: string, style = "") => `<tr><td class="pad" style="padding:0 40px;${style}">${inner}</td></tr>`;
const label = (text: string, color = BLUE) =>
  `<p style="margin:0 0 6px;font:bold 12px/1.4 ${SANS};letter-spacing:1.5px;text-transform:uppercase;color:${color}">${escape(text)}</p>`;
const paragraph = (text: string, style = "") =>
  `<p style="margin:0;font:15px/1.65 ${SANS};color:${NAVY};white-space:pre-line;word-break:break-word;${style}">${escape(text)}</p>`;
const facts = (items: [string, string][], struck = false) => table(items.map(([name, value]) =>
  `<tr><td width="34%" valign="top" style="padding:11px 0;border-bottom:1px solid ${LINE};font:13px/1.5 ${SANS};color:${MUTED}">${escape(name)}</td>` +
  `<td valign="top" style="padding:11px 0;border-bottom:1px solid ${LINE};font:bold 14px/1.5 ${SANS};color:${struck ? MUTED : NAVY};${struck ? "text-decoration:line-through;" : ""}">${escape(value)}</td></tr>`).join(""),
  `border-top:1px solid ${LINE}`);
const button = (url: string, text: string, color: string) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center"><tr><td align="center" bgcolor="${color}" style="background:${color};border-radius:3px;padding:15px 34px">` +
  `<a href="${escape(url)}" style="font:bold 15px/1.2 ${SANS};color:#ffffff;text-decoration:none;display:inline-block">${escape(text)}</a></td></tr></table>`;
const picture = (src: string, alt: string, width: number) =>
  `<img src="${escape(src)}" alt="${escape(alt)}" width="${width}" style="display:block;width:100%;max-width:${width}px;height:auto;border:0">`;

export function buildEmail(input: {
  type: MailType; lang: Lang; title: string; startsAt: Date; location: string; url: string; base: string;
  stopUrl?: string; inviter?: string; win?: Win; amount?: string; bannerUrl?: string; previousAt?: Date | null;
}) {
  const { type, lang, win, startsAt } = input;
  const t = words[lang], copy = t.mail[type];
  const name = win?.winnerName ?? input.inviter ?? "";
  // A function is used so that "$" in a title or name is kept as typed.
  const fill = (value: string) => value.replace(/\{(title|name)\}/g, (_, key) => (key === "title" ? input.title : name));
  const subject = fill(copy.subject).replace(/[\r\n]+/g, " ");
  const heading = fill(copy.heading), body = fill(copy.body);

  const when: [string, string][] = [[t.date, day(startsAt, lang)], [t.time, `${clock(startsAt, lang)} (${t.zone})`], [t.place, input.location]];
  const why = type === "winner" ? t.whyWin : type === "invite" ? t.whyInvite : type === "stopped" ? t.whyStop : type === "new" ? t.whyNew : t.whySub;
  const accent = type === "live" || type === "cancelled" ? RED : BLUE;
  const action = type === "live" ? RED : NAVY;
  const banner = input.bannerUrl ? `<tr><td style="padding:0">${picture(input.bannerUrl, input.title, 600)}</td></tr>` : "";
  const gap = (height: number) => `<tr><td height="${height}" style="font-size:0;line-height:0">&nbsp;</td></tr>`;

  const intro = (color = accent, ink = NAVY, centered = false) => row(
    `${label(copy.label, color)}<h1 class="title" style="margin:0 0 14px;font:normal 30px/1.25 ${SERIF};color:${ink};word-break:break-word">${escape(heading)}</h1>` +
    paragraph(body, `color:${ink}`), centered ? "text-align:center" : "");

  let content: string;
  if (type === "live") {
    const dark = `<tr><td class="pad" align="center" bgcolor="${DEEP}" style="background:${DEEP};padding:34px 40px">` +
      `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="${RED}" style="background:${RED};border-radius:2px;padding:7px 14px;font:bold 13px/1 ${SANS};letter-spacing:2px;color:#ffffff">&#9679;&nbsp;${escape(copy.label.toUpperCase())}</td></tr></table>` +
      `<h1 class="title" style="margin:18px 0 12px;font:normal 32px/1.25 ${SERIF};color:#ffffff;word-break:break-word">${escape(heading)}</h1>` +
      `<p style="margin:0 0 24px;font:15px/1.65 ${SANS};color:#e6f2ff">${escape(body)}</p>${button(input.url, copy.button, RED)}</td></tr>`;
    content = dark + banner + gap(24) + row(facts(when));
  } else if (type === "r1") {
    const block = `<tr><td class="pad" align="center" bgcolor="${NAVY}" style="background:${NAVY};padding:28px 40px">` +
      `${label(copy.label, "#bcd9ee")}<p style="margin:0;font:normal 40px/1.2 ${SERIF};color:#ffffff">${escape(clock(startsAt, lang))}</p>` +
      `<p style="margin:6px 0 0;font:15px/1.5 ${SANS};color:#ffffff">${escape(day(startsAt, lang))} &middot; ${escape(t.zone)}</p></td></tr>`;
    content = block + banner + gap(28) + intro() + gap(22) + row(facts([[t.place, input.location]])) + gap(28) + row(button(input.url, copy.button, action));
  } else if (type === "changed") {
    const old = input.previousAt
      ? row(label(t.before, MUTED) + facts([[t.date, day(input.previousAt, lang)], [t.time, clock(input.previousAt, lang)]], true)) + gap(22) : "";
    content = gap(32) + intro() + gap(24) + old + row(label(t.now) + facts(when)) + gap(28) + row(button(input.url, copy.button, action));
  } else if (type === "cancelled") {
    content = `<tr><td height="6" bgcolor="${RED}" style="background:${RED};font-size:0;line-height:0">&nbsp;</td></tr>` + gap(30) + intro() + gap(22) +
      row(facts(when, true)) + gap(28) + row(button(input.url, copy.button, action));
  } else if (type === "winner" && win) {
    const [first, ...rest] = win.images.map((id) => `${input.base}/api/media/${id}`);
    const photo = first ? row(picture(first, win.item, 520), "text-align:center") + gap(8) : "";
    const thumbs = rest.length ? row(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>${rest.slice(0, 4).map((src) =>
      `<td width="25%" valign="top" style="padding:0 8px 0 0">${picture(src, win.item, 118)}</td>`).join("")}</tr></table>`) + gap(8) : "";
    const amount = `<tr><td class="pad" style="padding:0 40px">${table(
      `<tr><td align="center" bgcolor="${TINT}" style="background:${TINT};border-top:2px solid ${NAVY};border-bottom:2px solid ${NAVY};padding:22px 12px">` +
      `${label(t.amount, MUTED)}<p class="title" style="margin:0;font:normal 34px/1.2 ${SERIF};color:${NAVY}">${escape(input.amount ?? win.amount)}</p></td></tr>`)}</td></tr>`;
    const section = (header: string, value: string) => gap(22) + row(label(header) + paragraph(value));
    content = gap(34) + intro(BLUE, NAVY, true) + gap(26) + photo + thumbs + gap(12) +
      row(label(t.item) + `<h2 style="margin:0 0 14px;font:normal 23px/1.3 ${SERIF};color:${NAVY};word-break:break-word">${escape(win.item)}</h2>` +
        facts([[t.lot, win.lotNumber], [t.auction, input.title], [t.date, day(startsAt, lang)]])) +
      (win.description ? section(t.about, win.description) : "") + gap(26) + amount +
      section(t.payment, win.payment || t.later) + section(t.collection, win.collection || t.later) + section(t.contact, win.contact) +
      gap(30) + row(button(input.url, copy.button, action)) + gap(14) + row(paragraph(t.private, `font-size:12px;color:${MUTED};text-align:center`));
  } else {
    content = banner + gap(32) + intro() + gap(24) + row(facts(when)) + gap(28) + row(button(input.url, copy.button, action));
  }

  const preheader = `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all">${escape(body)}</div>`;
  const header = `<tr><td class="pad" style="padding:22px 40px;border-bottom:1px solid ${LINE}">` +
    `<img src="${escape(input.base)}/api/brand/logo" width="111" height="48" alt="GemEx Auctions" style="display:block;border:0;font:bold 20px ${SANS};color:${NAVY}"></td></tr>`;
  const footer = `<tr><td class="pad" bgcolor="${TINT}" style="background:${TINT};border-top:1px solid ${LINE};padding:24px 40px;font:12px/1.7 ${SANS};color:${MUTED}">` +
    `<a href="${escape(`${input.base}/${lang}`)}" style="color:${NAVY};font-weight:bold;text-decoration:none">GemEx Auctions</a><br>${escape(why)}` +
    (input.stopUrl ? `<br><a href="${escape(input.stopUrl)}" style="color:${BLUE};text-decoration:underline">${escape(t.stop)}</a>` : "") + `</td></tr>`;

  const html = `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<meta name="color-scheme" content="light"><title>${escape(subject)}</title>` +
    `<style>@media (max-width:620px){.wrap{width:100%!important}.pad{padding-left:22px!important;padding-right:22px!important}.title{font-size:26px!important}}</style>` +
    `<!--[if mso]><style>table,td,p,a,strong{font-family:Arial,sans-serif!important}h1,h2,.title{font-family:Georgia,serif!important}</style><![endif]--></head>` +
    `<body style="margin:0;padding:0;background:#e9eef1">${preheader}` +
    table(`<tr><td align="center" style="padding:24px 10px">` +
      `<!--[if mso]><table role="presentation" width="600" align="center"><tr><td><![endif]-->` +
      `<table role="presentation" class="wrap" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:#ffffff;border-collapse:collapse;text-align:left">` +
      header + content + gap(36) + footer + `</table><!--[if mso]></td></tr></table><![endif]--></td></tr>`) +
    `</body></html>`;

  const line = ([key, value]: [string, string]) => `${key}: ${value}`;
  const details = win
    ? [[t.auction, input.title], [t.lot, win.lotNumber], [t.item, win.item], [t.amount, input.amount ?? win.amount], [t.date, day(startsAt, lang)]].map((x) => line(x as [string, string]))
      .concat(win.description ? [`${t.about}:\n${win.description}`] : [], `${t.payment}:\n${win.payment || t.later}`, `${t.collection}:\n${win.collection || t.later}`, `${t.contact}:\n${win.contact}`)
    : [...(input.previousAt ? [`${t.before}: ${formatDate(input.previousAt, lang)}`] : []), ...when.map(line)];
  const text = [`GemEx Auctions`, copy.label.toUpperCase(), heading, body, input.title, ...details, `${copy.button}: ${input.url}`,
    why, win ? t.private : "", input.stopUrl ? `${t.stop}: ${input.stopUrl}` : "", `${input.base}/${lang}`].filter(Boolean).join("\n\n");

  return { subject, text, html };
}
