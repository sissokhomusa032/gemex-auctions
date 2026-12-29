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
  en: { hint: "Call each winner, then record what happened.", none: "No confirmed winners yet.", parcel: "Parcel number (optional)", save: "Save", call: "Call", lot: "Item", status: { waiting: "Waiting", paid: "Paid", collected: "Collected", sent: "Sent" } },
  sw: { hint: "Mpigie kila mshindi, kisha andika kilichotokea.", none: "Bado hakuna washindi waliothibitishwa.", parcel: "Namba ya mzigo (si lazima)", save: "Hifadhi", call: "Piga simu", lot: "Bidhaa", status: { waiting: "Inasubiri", paid: "Amelipa", collected: "Amechukua", sent: "Imetumwa" } },
  zh: { hint: "致电每位中标人，然后记录处理结果。", none: "暂无已确认的中标人。", parcel: "包裹号（选填）", save: "保存", call: "致电", lot: "拍品", status: { waiting: "待处理", paid: "已付款", collected: "已自取", sent: "已寄出" } },
};

async function save(lang: string, form: FormData) {
  "use server";
  const user = await getAuctioneer();
  const resultId = Number(form.get("resultId"));
  const status = String(form.get("status"));
  const parcel = String(form.get("parcel") ?? "").trim().slice(0, 80);
  if (!user || !Number.isSafeInteger(resultId) || resultId <= 0 || !(statuses as readonly string[]).includes(status)) return;
  // The join on the owner means nobody can change another auctioneer's winner.
  await getPool().execute(
    `INSERT INTO winner_followups (result_id, status, parcel_number, created_by)
     SELECT w.id, ?, ?, ? FROM live_lot_results w JOIN auctions a ON a.id = w.auction_id
     WHERE w.id = ? AND a.created_by = ? AND w.deleted_at IS NULL
     ON DUPLICATE KEY UPDATE status = VALUES(status), parcel_number = VALUES(parcel_number), updated_by = VALUES(created_by)`,
    [status, parcel || null, user.id, resultId, user.id]);
  redirect(`/${lang === "sw" || lang === "zh" ? lang : "en"}/auctioneer/winners`);
}

async function Winners({ params }: { params: Promise<{ lang: string }> }) {
  await connection();
  const { lang } = await params;
  const user = await getAuctioneer();
  if (!user) redirect(`/${lang}/login?next=/${lang}/auctioneer/winners`);
  if (!isLocale(lang)) notFound();
  const w = words[lang];
  const [rows] = await getPool().execute<RowDataPacket[]>(
    `SELECT w.id, w.amount, u.full_name, u.phone, a.title, COALESCE(l.name, m.lot_number) AS item, f.status, f.parcel_number
     FROM live_lot_results w
     JOIN auctions a ON a.id = w.auction_id
     JOIN users u ON u.id = w.winner_user_id
     LEFT JOIN auction_lots l ON l.id = w.lot_id AND w.manual_lot_id IS NULL
     LEFT JOIN live_manual_lots m ON m.id = w.manual_lot_id
     LEFT JOIN winner_followups f ON f.result_id = w.id AND f.deleted_at IS NULL
     WHERE a.created_by = ? AND w.deleted_at IS NULL AND a.deleted_at IS NULL
     ORDER BY w.id DESC`, [user.id]);

  return (
    <div className="mx-auto grid max-w-4xl gap-4">
      <p className="text-sm text-muted">{w.hint}</p>
      {!rows.length && <p className="rounded-2xl bg-surface p-8 text-center text-muted">{w.none}</p>}
      <ul className="grid gap-3">
        {rows.map((r) => (
          <li key={r.id} className="grid gap-3 rounded-lg border border-border bg-background p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="break-words font-semibold">{r.full_name}</h2>
                <p className="break-words text-sm text-muted">{w.lot}: {r.item ?? "—"} · {r.title}</p>
                <p className="font-semibold tabular-nums text-primary-strong">{formatTzs(r.amount, lang)}</p>
              </div>
              {r.phone && <a href={`tel:${r.phone}`} className="btn">{w.call} {r.phone}</a>}
            </div>
            <form action={save.bind(null, lang)} className="flex flex-wrap gap-2">
              <input type="hidden" name="resultId" value={r.id} />
              <select name="status" defaultValue={r.status ?? "waiting"} aria-label="Status" className="rounded-lg border border-border bg-background px-3 py-2">
                {statuses.map((s) => <option key={s} value={s}>{w.status[s]}</option>)}
              </select>
              <input name="parcel" defaultValue={r.parcel_number ?? ""} maxLength={80} placeholder={w.parcel} aria-label={w.parcel}
                className="min-w-0 flex-1 rounded-lg border border-border bg-background px-3 py-2" />
              <button type="submit" className="btn">{w.save}</button>
            </form>
          </li>
        ))}
      </ul>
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
