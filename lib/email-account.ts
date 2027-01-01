// Account emails: verification code, password reset and welcome. Header and footer come from email-layout.
import "server-only";
import nodemailer from "nodemailer";
import type { RowDataPacket } from "mysql2/promise";
import { getPool } from "./db";
import { formatDate, toLang } from "./email-templates";
import { BLUE, button, escape, layout, LINE, MUTED, NAVY, SANS, SERIF, TINT } from "./email-layout";
import { appUrl } from "./links";
import { sendLogged } from "./mail-log";

const words = {
  en: {
    why: "You are receiving this because this address was used on GemEx Auctions.",
    subject: "Welcome to GemEx Auctions", heading: "Welcome, {name}", body: "Thank you for creating your account. Here are our upcoming auctions.",
    none: "There are no upcoming auctions yet. We look forward to seeing you soon.", view: "View Auction", all: "Explore GemEx Auctions", copy: "Copy code",
  },
  sw: {
    why: "Umepokea barua hii kwa sababu anwani hii imetumika kwenye GemEx Auctions.",
    subject: "Karibu GemEx Auctions", heading: "Karibu, {name}", body: "Asante kwa kufungua akaunti. Hii ni minada ijayo.",
    none: "Bado hakuna mnada ujao. Tunatarajia kukuona hivi karibuni.", view: "Angalia Mnada", all: "Tembelea GemEx Auctions", copy: "Nakili namba",
  },
  zh: {
    why: "您收到此邮件，是因为该邮箱已在 GemEx Auctions 使用。",
    subject: "欢迎加入 GemEx Auctions", heading: "欢迎您，{name}", body: "感谢您注册账户。以下是即将举行的拍卖。",
    none: "暂无即将举行的拍卖，期待很快与您相见。", view: "查看拍卖", all: "浏览 GemEx Auctions", copy: "复制验证码",
  },
};

const title = (text: string) =>
  `<h1 class="title" style="margin:0 0 14px;font:normal 30px/1.25 ${SERIF};color:${NAVY}">${escape(text)}</h1>`;
const para = (text: string, color = NAVY) => `<p style="margin:0;font:15px/1.65 ${SANS};color:${color}">${escape(text)}</p>`;
const row = (inner: string, top = 24) => `<tr><td class="pad" align="center" style="padding:${top}px 40px 0;text-align:center">${inner}</td></tr>`;

export function buildCodeEmail(input: { lang: string; subject: string; body: string; expiry: string; code: string }) {
  const lang = toLang(input.lang), base = appUrl();
  const code = `<p style="margin:0;padding:20px;background:${TINT};border-top:2px solid ${NAVY};border-bottom:2px solid ${NAVY};font:bold 36px/1.2 ${SANS};letter-spacing:10px;color:${NAVY}">${escape(input.code)}</p>`;
  // Mail apps block scripts, so the icon opens a small page that copies. The code after # is never sent to the server.
  const copy = `<a href="${escape(`${base}/api/copy-code?lang=${lang}#${input.code}`)}" title="${escape(words[lang].copy)}" aria-label="${escape(words[lang].copy)}" style="display:inline-block;padding:10px 16px;border:1px solid ${LINE};border-radius:6px;font-size:24px;text-decoration:none">&#128203;</a>`;
  const html = layout({ base, lang, why: words[lang].why, subject: input.subject, preheader: input.body,
    content: row(title(input.subject) + para(input.body), 32) + row(code) + row(copy, 12) + row(para(input.expiry, MUTED)) });
  return { subject: input.subject, html, text: `GemEx Auctions\n\n${input.body}\n\n${input.code}\n\n${input.expiry}` };
}

export async function buildWelcomeEmail(language: string, name: string) {
  const lang = toLang(language), w = words[lang], base = appUrl();
  const [list] = await getPool().execute<RowDataPacket[]>(
    `SELECT a.id, a.title, a.location, a.starts_at,
       (SELECT MAX(m.id) FROM media m WHERE m.auction_id = a.id AND m.kind = 'banner' AND m.deleted_at IS NULL) AS banner_id
     FROM auctions a WHERE a.deleted_at IS NULL AND a.published_at IS NOT NULL
       AND a.starts_at > UTC_TIMESTAMP()
     ORDER BY a.starts_at DESC LIMIT 20`);
  const url = (id: number) => `${base}/${lang}/auctions/${id}`;
  const card = (a: RowDataPacket) =>
    `<div style="border:1px solid ${LINE};border-radius:6px;overflow:hidden;text-align:left">` +
    (a.banner_id ? `<img src="${escape(`${base}/api/media/${a.banner_id}`)}" alt="" width="250" style="display:block;width:100%;height:auto;border:0">` : "") +
    `<div style="padding:12px"><p style="margin:0 0 4px;font:normal 17px/1.3 ${SERIF};color:${NAVY}">${escape(String(a.title))}</p>` +
    `<p style="margin:0 0 10px;font:12px/1.5 ${SANS};color:${MUTED}">${escape(formatDate(a.starts_at as Date, lang))}<br>${escape(String(a.location))}</p>` +
    `<a href="${escape(url(a.id))}" style="font:bold 13px ${SANS};color:${BLUE}">${escape(w.view)}</a></div></div>`;
  // Two cards per row.
  let grid = "";
  for (let i = 0; i < list.length; i += 2) {
    grid += `<tr>${[list[i], list[i + 1]].map((a) => `<td width="50%" valign="top" style="padding:6px">${a ? card(a) : ""}</td>`).join("")}</tr>`;
  }
  const heading = w.heading.replace("{name}", () => name);
  const html = layout({ base, lang, why: w.why, subject: w.subject, preheader: w.body,
    content: row(title(heading) + para(list.length ? w.body : w.none), 32) +
      (grid ? `<tr><td class="pad" style="padding:18px 34px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${grid}</table></td></tr>` : "") +
      row(button(`${base}/${lang}`, w.all)) });
  const text = [`GemEx Auctions`, heading, list.length ? w.body : w.none,
    ...list.map((a) => `${a.title}\n${formatDate(a.starts_at as Date, lang)}\n${url(a.id)}`), `${base}/${lang}`].join("\n\n");
  return { subject: w.subject, html, text };
}

// Never throws: a mail problem must not undo a successful registration.
export async function sendWelcome(userId: number, lang: string) {
  try {
    const { MAIL_HOST, MAIL_PORT, MAIL_SECURE, MAIL_USERNAME, MAIL_PASSWORD, MAIL_FROM_NAME, MAIL_REPLY_TO } = process.env;
    const [users] = await getPool().execute<RowDataPacket[]>("SELECT email, full_name FROM users WHERE id = ? AND deleted_at IS NULL", [userId]);
    if (!users[0] || !MAIL_HOST || !MAIL_USERNAME || !MAIL_PASSWORD) return;
    const mail = nodemailer.createTransport({ host: MAIL_HOST, port: Number(MAIL_PORT), secure: MAIL_SECURE === "true", auth: { user: MAIL_USERNAME, pass: MAIL_PASSWORD } });
    await sendLogged(mail, userId, {
      from: { name: MAIL_FROM_NAME ?? "GemEx Auctions", address: MAIL_USERNAME }, replyTo: MAIL_REPLY_TO,
      to: String(users[0].email), ...(await buildWelcomeEmail(lang, String(users[0].full_name))),
    });
  } catch (error) {
    console.error("Welcome email failed:", (error as { code?: string }).code);
  }
}
