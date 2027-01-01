import { Suspense } from "react";
import { Card, Notice, field, loading } from "@/components/admin/ui";
import { queryRows, requireAdmin } from "@/lib/admin";
import { act } from "../actions";
import { winnerStatuses } from "../statuses";

async function Winners({ params, searchParams }: { params: Promise<{ lang: string }>; searchParams: Promise<{ message?: string | string[] }> }) {
  const { lang } = await params;
  await requireAdmin(lang, "/winners");
  const { message } = await searchParams;
  const winners = await queryRows(
    `SELECT w.id, w.amount, u.full_name, u.phone, a.title, f.status FROM live_lot_results w
      JOIN users u ON u.id = w.winner_user_id JOIN auctions a ON a.id = w.auction_id
      LEFT JOIN winner_followups f ON f.result_id = w.id AND f.deleted_at IS NULL
      WHERE w.deleted_at IS NULL ORDER BY w.id DESC LIMIT 100`);
  const run = act.bind(null, lang);

  return (
    <div className="mx-auto grid max-w-6xl gap-5">
      <Notice message={message} />
      <Card title="Winners">
        {!winners.length && <p className="text-muted">No winners yet.</p>}
        {winners.map((w) => (
          <form key={w.id} action={run} className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2">
            <input type="hidden" name="type" value="status" />
            <input type="hidden" name="resultId" value={w.id} />
            <span>{w.full_name} · {w.phone ?? "—"} · {w.title} · TZS {Number(w.amount).toLocaleString("en-US")}</span>
            <span className="flex gap-2">
              <select name="status" defaultValue={w.status ?? "waiting"} aria-label="Winner status" className={field}>
                {winnerStatuses.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <button type="submit" className="btn">Save</button>
            </span>
          </form>
        ))}
      </Card>
    </div>
  );
}

export default function AdminWinnersPage({ params, searchParams }: PageProps<"/[lang]/admin/winners">) {
  return (
    <Suspense fallback={loading}>
      <Winners params={params} searchParams={searchParams} />
    </Suspense>
  );
}
