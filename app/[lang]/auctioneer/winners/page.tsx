import type { RowDataPacket } from "mysql2/promise";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getAuctioneer } from "@/lib/auctions";
import { getPool } from "@/lib/db";
import { isLocale } from "@/lib/i18n";
import { formatTzs } from "@/lib/money";

const words = {
  en: { none: "No closed auctions or winners yet.", noWinner: "No confirmed winners in this auction.", closed: "Closed", open: "Still open", save: "Save", call: "Call", setup: "What winners are told", payment: "Payment instructions", collection: "Collection or delivery instructions", contact: "Contact for winners", email: "Email", mail: { pending: "queued", sending: "sending", sent: "sent", failed: "failed, please call", cancelled: "not sent", none: "not queued" } },
  sw: { none: "Bado hakuna minada iliyofungwa wala washindi.", noWinner: "Hakuna washindi waliothibitishwa kwenye mnada huu.", closed: "Umefungwa", open: "Bado uko wazi", save: "Hifadhi", call: "Piga simu", setup: "Washindi wanaambiwa nini", payment: "Maelekezo ya malipo", collection: "Maelekezo ya kuchukua au kuletewa", contact: "Mawasiliano kwa washindi", email: "Barua pepe", mail: { pending: "inasubiri", sending: "inatumwa", sent: "imetumwa", failed: "imeshindikana, mpigie", cancelled: "haikutumwa", none: "haijapangwa" } },
  zh: { none: "暂无已结束的拍卖或中标人。", noWinner: "本场拍卖没有已确认的中标人。", closed: "已结束", open: "进行中", save: "保存", call: "致电", setup: "给中标人的说明", payment: "付款说明", collection: "自取或配送说明", contact: "中标人联系方式", email: "邮件", mail: { pending: "排队中", sending: "发送中", sent: "已发送", failed: "发送失败，请致电", cancelled: "未发送", none: "未排队" } },
};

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
  redirect(`/${isLocale(lang) ? lang : "en"}/auctioneer/winners`);
}

const field = "w-full rounded-lg border border-border bg-background px-3 py-2";

async function Winners({ params }: { params: Promise<{ lang: string }> }) {
  await connection();
  const { lang } = await params;
  const user = await getAuctioneer();
  if (!user) redirect(`/${lang}/login?next=/${lang}/auctioneer/winners`);
  if (!isLocale(lang)) notFound();
  const w = words[lang];
  const ended = "(SELECT MAX(s.ended_at) FROM live_sessions s WHERE s.auction_id = a.id AND s.status = 'completed' AND s.deleted_at IS NULL)";
  const [[auctions], [rows]] = await Promise.all([
    getPool().execute<RowDataPacket[]>(
      `SELECT a.id, a.title, d.payment, d.collection, d.contact, ${ended} AS ended_at FROM auctions a
       LEFT JOIN auction_email_details d ON d.auction_id = a.id AND d.deleted_at IS NULL
       WHERE a.created_by = ? AND a.deleted_at IS NULL
         AND (EXISTS (SELECT 1 FROM live_sessions x WHERE x.auction_id = a.id AND x.status <> 'cancelled' AND x.deleted_at IS NULL)
           OR EXISTS (SELECT 1 FROM live_lot_results r WHERE r.auction_id = a.id AND r.deleted_at IS NULL))
       ORDER BY ended_at DESC, a.starts_at DESC`, [user.id]),
    getPool().execute<RowDataPacket[]>(
      `SELECT w.id, w.auction_id, w.amount, u.full_name, u.phone, COALESCE(l.name, m.lot_number) AS item, q.status AS mail
       FROM live_lot_results w
       JOIN auctions a ON a.id = w.auction_id
       JOIN users u ON u.id = w.winner_user_id
       LEFT JOIN auction_lots l ON l.id = w.lot_id AND w.manual_lot_id IS NULL
       LEFT JOIN live_manual_lots m ON m.id = w.manual_lot_id
       LEFT JOIN email_queue q ON q.dedupe_key = CONCAT('winner:', w.id)
       WHERE a.created_by = ? AND w.deleted_at IS NULL AND a.deleted_at IS NULL
       ORDER BY w.id`, [user.id]),
  ]);
  const date = new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Dar_es_Salaam" });

  return (
    <div className="mx-auto grid max-w-4xl gap-6">
      {!auctions.length && <p className="rounded-2xl bg-surface p-8 text-center text-muted">{w.none}</p>}
      {auctions.map((a) => {
        const winners = rows.filter((r) => r.auction_id === a.id);
        return (
          <section key={a.id} className="grid gap-3 rounded-2xl border border-border bg-background p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="min-w-0 break-words font-display text-xl">{a.title}</h2>
              <span className="rounded-md px-2 py-1 text-sm text-white" style={{ background: a.ended_at ? "#b3261e" : "#2f6f99" }}>
                {a.ended_at ? `${w.closed} · ${date.format(a.ended_at)}` : w.open}
              </span>
            </div>
            {!winners.length && <p className="text-sm text-muted">{w.noWinner}</p>}
            <ul className="grid gap-2">
              {winners.map((r) => (
                <li key={r.id} className="flex flex-wrap items-start justify-between gap-2 border-t border-border pt-2">
                  <div className="min-w-0">
                    <p className="break-words font-semibold">{r.full_name}</p>
                    <p className="break-words text-sm text-muted">{r.item ?? "—"} · {w.email}: {w.mail[(r.mail ?? "none") as keyof typeof w.mail]}</p>
                    {r.phone && <a href={`tel:${r.phone}`} className="nav-link">{w.call} {r.phone}</a>}
                  </div>
                  <p className="font-bold tabular-nums text-primary-strong">{formatTzs(r.amount, lang)}</p>
                </li>
              ))}
            </ul>
            <details>
              <summary className="cursor-pointer text-sm font-semibold">{w.setup}</summary>
              <form action={saveDetails.bind(null, lang)} className="mt-3 grid gap-3">
                <input type="hidden" name="auctionId" value={a.id} />
                <label className="grid gap-1 text-sm">{w.payment}<textarea name="payment" rows={3} maxLength={2000} defaultValue={a.payment ?? ""} className={field} /></label>
                <label className="grid gap-1 text-sm">{w.collection}<textarea name="collection" rows={3} maxLength={2000} defaultValue={a.collection ?? ""} className={field} /></label>
                <label className="grid gap-1 text-sm">{w.contact}<input name="contact" maxLength={300} defaultValue={a.contact ?? ""} className={field} /></label>
                <button type="submit" className="btn justify-self-start">{w.save}</button>
              </form>
            </details>
          </section>
        );
      })}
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
