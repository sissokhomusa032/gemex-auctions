import { unstable_rethrow } from "next/navigation";
import nodemailer from "nodemailer";
import type { RowDataPacket } from "mysql2/promise";
import { getAuctioneer } from "@/lib/auctions";
import { getPool } from "@/lib/db";
import { buildCodeEmail, buildWelcomeEmail } from "@/lib/email-account";
import { getDictionary } from "@/lib/i18n";
import { describeError, sendLogged } from "@/lib/mail-log";
import { buildEmail, type MailType } from "@/lib/email-templates";
import { appUrl } from "@/lib/links";
import { listLots } from "@/lib/lots";
import { formatTzs } from "@/lib/money";

export const maxDuration = 60;

const TO = "infome054@gmail.com";
const TYPES: MailType[] = ["new", "invite", "r3", "r1", "live", "changed", "cancelled", "stopped", "winner"];

const page = (message: string, button: boolean) => new Response(
  `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Test emails</title><body style="font-family:sans-serif;padding:32px"><h1>Test emails</h1><p style="white-space:pre-line">${message}</p>${button ? `<form method="post"><button>Send ${TYPES.length + 3} test emails to ${TO}</button></form>` : ""}`,
  { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });

const safeText = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;");

// API addresses have no language prefix, so this page links to the English sign-in.
const signIn = () => page('Sign in as the auctioneer first, then open this address again.\n<a href="/en/login">Sign in</a>', false);

// Shows the reason on the page instead of the browser's "This page isn't working".
async function safely(run: () => Promise<Response>) {
  try {
    return await run();
  } catch (error) {
    unstable_rethrow(error);
    console.error("Test emails failed:", error);
    // A missing setting is safe to name. Other error messages stay in the server log.
    const message = (error as Error).message ?? "";
    const code = (error as { code?: string }).code ?? (message.endsWith("is not configured") ? message : "see the server log");
    return page(`Something failed: ${code}`, false);
  }
}

export async function GET() {
  return safely(async () => {
    if (!(await getAuctioneer())) return signIn();
    return page("These are samples. Their unsubscribe and winner links only open the auction page.", true);
  });
}

export async function POST() {
  return safely(send);
}

async function send() {
  const user = await getAuctioneer();
  if (!user) return signIn();
  const { MAIL_HOST, MAIL_PORT, MAIL_SECURE, MAIL_USERNAME, MAIL_PASSWORD } = process.env;
  if (!MAIL_HOST || !MAIL_USERNAME || !MAIL_PASSWORD) return page("Mail is not configured.", false);

  const [rows] = await getPool().execute<RowDataPacket[]>(
    `SELECT a.id, a.title, a.location, a.starts_at,
       (SELECT MAX(m.id) FROM media m WHERE m.auction_id = a.id AND m.kind = 'banner' AND m.deleted_at IS NULL) AS banner_id
     FROM auctions a WHERE a.created_by = ? AND a.published_at IS NOT NULL AND a.deleted_at IS NULL
       AND EXISTS (SELECT 1 FROM auction_lots l WHERE l.auction_id = a.id AND l.deleted_at IS NULL)
     ORDER BY a.id DESC LIMIT 1`, [user.id]);
  const a = rows[0];
  if (!a) return page("Publish an auction with at least one lot, or run the seeder, then try again.", false);

  const base = appUrl();
  const url = `${base}/en/auctions/${a.id}`;
  const lot = (await listLots(Number(a.id), "en"))[0];
  const startsAt = a.starts_at as Date;
  const common = {
    lang: "en" as const, title: String(a.title), startsAt, location: String(a.location), base, url,
    bannerUrl: a.banner_id ? `${base}/api/media/${a.banner_id}` : undefined,
  };
  const win = {
    resultId: 0, auctionId: Number(a.id), winnerName: user.name, winnerEmail: TO, lang: "en", title: common.title, startsAt,
    lotNumber: "001", item: lot.name, description: lot.description, images: lot.imageId ? [lot.imageId] : [],
    amount: String(lot.startingPrice), payment: "Sample payment instructions.", collection: "Sample collection instructions.", contact: TO,
  };
  const mail = nodemailer.createTransport({
    host: MAIL_HOST, port: Number(MAIL_PORT), secure: MAIL_SECURE === "true", auth: { user: MAIL_USERNAME, pass: MAIL_PASSWORD },
  });
  const results: string[] = [];
  for (const type of TYPES) {
    const email = buildEmail({
      ...common, type, inviter: user.name,
      stopUrl: type === "winner" || type === "stopped" ? undefined : url,
      previousAt: type === "changed" ? new Date(startsAt.getTime() - 86400000) : null,
      win: type === "winner" ? win : undefined,
      amount: type === "winner" ? formatTzs(win.amount, "en") : undefined,
    });
    try {
      await sendLogged(mail, user.id, {
        from: { name: process.env.MAIL_FROM_NAME ?? "GemEx Auctions", address: MAIL_USERNAME },
        to: TO, ...email, subject: `[TEST] ${email.subject}`,
      });
      results.push(`${type}: accepted by SMTP`);
    } catch (error) {
      console.error("Test email failed:", error);
      results.push(`${type}: failed - ${safeText(describeError(error))}`);
    }
  }
  // The account emails: registration/resend code and password reset, with a dummy code.
  const d = getDictionary("en");
  for (const [name, subject, body, expiry] of [
    ["verification code", d.email.subject, d.email.body, d.email.expiry],
    ["password reset", d.reset.mailSubject, d.reset.mailBody, d.reset.mailExpiry],
  ]) {
    try {
      await sendLogged(mail, user.id, {
        from: { name: process.env.MAIL_FROM_NAME ?? "GemEx Auctions", address: MAIL_USERNAME },
        to: TO, ...buildCodeEmail({ lang: "en", subject, body, expiry, code: "000000" }), subject: `[TEST] ${subject}`,
      });
      results.push(`${name}: accepted by SMTP`);
    } catch (error) {
      results.push(`${name}: failed - ${safeText(describeError(error))}`);
    }
  }
  try {
    const welcome = await buildWelcomeEmail("en", user.name);
    await sendLogged(mail, user.id, {
      from: { name: process.env.MAIL_FROM_NAME ?? "GemEx Auctions", address: MAIL_USERNAME },
      to: TO, ...welcome, subject: `[TEST] ${welcome.subject}`,
    });
    results.push("welcome: accepted by SMTP");
  } catch (error) {
    results.push(`welcome: failed - ${safeText(describeError(error))}`);
  }
  // Non-secret settings, to spot a wrong port or TLS choice (465 needs MAIL_SECURE=true, 587 needs false).
  results.push(safeText(`\nSMTP ${MAIL_HOST}:${MAIL_PORT} secure=${MAIL_SECURE}`));
  return page(results.join("\n"), false);
}
