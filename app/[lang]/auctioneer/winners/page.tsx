import type { RowDataPacket } from "mysql2/promise";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getAuctioneer } from "@/lib/auctions";
import { getPool } from "@/lib/db";
import { isLocale } from "@/lib/i18n";
import { formatTzs } from "@/lib/money";

const statuses = ["waiting", "paid", "collected", "sent"] as const;
const words = {
  en: { none: "No confirmed winners yet.", save: "Save", call: "Call", winners: "Winners", open: "Waiting for payment", setup: "What winners are told", setupHint: "Fill this in before you confirm a winner. It is sent in the congratulations email.", payment: "Payment instructions", collection: "Collection or delivery instructions", contact: "Contact for winners", email: "Email", mail: { pending: "queued", sending: "sending", sent: "sent", failed: "failed, please call", cancelled: "not sent", none: "not queued" }, status: { waiting: "Waiting", paid: "Paid", collected: "Collected", sent: "Sent" } },
  sw: { none: "Bado hakuna washindi waliothibitishwa.", save: "Hifadhi", call: "Piga simu", winners: "Washindi", open: "Wanasubiri malipo", setup: "Washindi wanaambiwa nini", setupHint: "Jaza kabla ya kuthibitisha mshindi. Hutumwa kwenye barua pepe ya pongezi.", payment: "Maelekezo ya malipo", collection: "Maelekezo ya kuchukua au kuletewa", contact: "Mawasiliano kwa washindi", email: "Barua pepe", mail: { pending: "inasubiri", sending: "inatumwa", sent: "imetumwa", failed: "imeshindikana, mpigie", cancelled: "haikutumwa", none: "haijapangwa" }, status: { waiting: "Inasubiri", paid: "Amelipa", collected: "Amechukua", sent: "Imetumwa" } },
  zh: { none: "暂无已确认的中标人。", save: "保存", call: "致电", winners: "中标人", open: "待付款", setup: "给中标人的说明", setupHint: "请在确认中标人之前填写，内容会写入祝贺邮件。", payment: "付款说明", collection: "自取或配送说明", contact: "中标人联系方式", email: "邮件", mail: { pending: "排队中", sending: "发送中", sent: "已发送", failed: "发送失败，请致电", cancelled: "未发送", none: "未排队" }, status: { waiting: "待处理", paid: "已付款", collected: "已自取", sent: "已寄出" } },
};

const safe = (lang: string) => (lang === "sw" || lang === "zh" ? lang : "en");

async function saveStatus(lang: string, form: FormData) {
  "use server";
  const user = await getAuctioneer();
  const resultId = Number(form.get("resultId"));
  const status = String(form.get("status"));
  if (!user || !Number.isSafeInteger(resultId) || resultId <= 0 || !(statuses as readonly string[]).includes(status)) return;
  // The join on the owner means nobody can change another auctioneer's winner.
  await getPool().execute(
    `INSERT INTO winner_followups (result_id, status, created_by)
     SELECT w.id, ?, ? FROM live_lot_results w JOIN auctions a ON a.id = w.auction_id
     WHERE w.id = ? AND a.created_by = ? AND w.deleted_at IS NULL
     ON DUPLICATE KEY UPDATE status = VALUES(status), updated_by = VALUES(created_by)`,
    [status, user.id, resultId, user.id]);
  redirect(`/${safe(lang)}/auctioneer/winners`);
}

async function saveDetails(lang: string, form: FormData) {
  "use server";
  const user = await getAuctioneer();
  const auctionId = Number(form.get("auctionId"));
  if (!user || !Number.isSafeInteger(auctionId) || auctionId <= 0) return;
  const value = (name: string, max: number) => String(form.get(name) ?? "").trim().slice(0, max) || null;
  await getPool().execute(
    `INSERT INTO auction_email_details (auction_id, payment, collection, contact, created_by)
     SELECT a.id, ?, ?, ?, ? FROM auctions a WHERE a.id = ? AND a.created_by = ? AND a.deleted_at IS NULL
     ON DUPLICATE KEY UPDATE payment = VALUES(payment), collection = VALUES(collection), contact = VALUES(contact), updated_by = VALUES(created_by)`,
    [value("payment", 2000), value("collection", 2000), value("contact", 300), user.id, auctionId, user.id]);
  redirect(`/${safe(lang)}/auctioneer/winners`);
}

const field = "w-full rounded-lg border border-border bg-background px-3 py-2";

async function Winners({ params }: { params: Promise<{ lang: string }> }) {
  await connection();
  const { lang } = await params;
  const user = await getAuctioneer();
  if (!user) redirect(`/${lang}/login?next=/${lang}/auctioneer/winners`);
  if (!isLocale(lang)) notFound();
  const w = words[lang];
  const [[rows], [auctions]] = await Promise.all([
    getPool().execute<RowDataPacket[]>(
      `SELECT w.id, w.amount, u.full_name, u.phone, a.title, COALESCE(l.name, m.lot_number) AS item, f.status, q.status AS mail
       FROM live_lot_results w
       JOIN auctions a ON a.id = w.auction_id
       JOIN users u ON u.id = w.winner_user_id
       LEFT JOIN auction_lots l ON l.id = w.lot_id AND w.manual_lot_id IS NULL
       LEFT JOIN live_manual_lots m ON m.id = w.manual_lot_id
       LEFT JOIN winner_followups f ON f.result_id = w.id AND f.deleted_at IS NULL
       LEFT JOIN email_queue q ON q.dedupe_key = CONCAT('winner:', w.id)
       WHERE a.created_by = ? AND w.deleted_at IS NULL AND a.deleted_at IS NULL
       ORDER BY w.id DESC`, [user.id]),
    getPool().execute<RowDataPacket[]>(
      `SELECT a.id, a.title, d.payment, d.collection, d.contact FROM auctions a
       LEFT JOIN auction_email_details d ON d.auction_id = a.id AND d.deleted_at IS NULL
       WHERE a.created_by = ? AND a.deleted_at IS NULL ORDER BY a.starts_at DESC LIMIT 20`, [user.id]),
  ]);
  const open = rows.filter((r) => (r.status ?? "waiting") === "waiting").length;

  return (
    <div className="mx-auto grid max-w-4xl gap-6">
      <dl className="grid grid-cols-2 gap-3">
        {([[w.winners, rows.length], [w.open, open]] as const).map(([label, value]) => (
          <div key={label} className="rounded-2xl bg-surface p-4">
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="text-2xl font-bold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>

      {!rows.length && <p className="rounded-2xl bg-surface p-8 text-center text-muted">{w.none}</p>}
      <ul className="grid gap-3">
        {rows.map((r) => (
          <li key={r.id} className="grid gap-3 rounded-2xl border border-border bg-background p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="break-words font-display text-xl">{r.full_name}</h2>
                <p className="break-words text-sm text-muted">{r.item ?? "—"} · {r.title}</p>
                <p className="text-sm text-muted">{w.email}: {w.mail[(r.mail ?? "none") as keyof typeof w.mail]}</p>
              </div>
              <p className="text-xl font-bold tabular-nums text-primary-strong">{formatTzs(r.amount, lang)}</p>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
              <form action={saveStatus.bind(null, lang)} className="flex flex-wrap gap-2">
                <input type="hidden" name="resultId" value={r.id} />
                <select name="status" defaultValue={r.status ?? "waiting"} aria-label="Status" className="rounded-lg border border-border bg-background px-3 py-2">
                  {statuses.map((s) => <option key={s} value={s}>{w.status[s]}</option>)}
                </select>
                <button type="submit" className="btn">{w.save}</button>
              </form>
              {r.phone && <a href={`tel:${r.phone}`} className="nav-link">{w.call} {r.phone}</a>}
            </div>
          </li>
        ))}
      </ul>

      <section className="grid gap-3">
        <h2 className="font-display text-2xl">{w.setup}</h2>
        <p className="text-sm text-muted">{w.setupHint}</p>
        {auctions.map((a) => (
          <details key={a.id} className="rounded-2xl border border-border p-4">
            <summary className="cursor-pointer font-semibold">{a.payment || a.collection ? "✓ " : ""}{a.title}</summary>
            <form action={saveDetails.bind(null, lang)} className="mt-3 grid gap-3">
              <input type="hidden" name="auctionId" value={a.id} />
              <label className="grid gap-1 text-sm">{w.payment}<textarea name="payment" rows={3} maxLength={2000} defaultValue={a.payment ?? ""} className={field} /></label>
              <label className="grid gap-1 text-sm">{w.collection}<textarea name="collection" rows={3} maxLength={2000} defaultValue={a.collection ?? ""} className={field} /></label>
              <label className="grid gap-1 text-sm">{w.contact}<input name="contact" maxLength={300} defaultValue={a.contact ?? ""} className={field} /></label>
              <button type="submit" className="btn justify-self-start">{w.save}</button>
            </form>
          </details>
        ))}
      </section>
    </div>
  );
}

export default function WinnersPage({ params }: PageProps<"/[lang]/auctioneer/winners">) {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-xl bg-background" />}>
      <Winners params={params} />
    </Suspense>
  );
}
