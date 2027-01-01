import { Suspense } from "react";
import { Card, Notice, eastAfricaDate, field, loading } from "@/components/admin/ui";
import { queryRows, requireAdmin } from "@/lib/admin";
import { act } from "../actions";

async function Auctions({ params, searchParams }: { params: Promise<{ lang: string }>; searchParams: Promise<{ message?: string | string[] }> }) {
  const { lang } = await params;
  await requireAdmin(lang, "/auctions");
  const { message } = await searchParams;
  const [auctioneers, auctions, clients] = await Promise.all([
    queryRows("SELECT id, full_name FROM users WHERE role = 'auctioneer' AND deleted_at IS NULL ORDER BY full_name"),
    queryRows(`SELECT a.id, a.title, a.starts_at, a.published_at, u.full_name,
            (SELECT s.status FROM live_sessions s WHERE s.auction_id = a.id AND s.deleted_at IS NULL ORDER BY s.id DESC LIMIT 1) AS status
          FROM auctions a JOIN users u ON u.id = a.created_by WHERE a.deleted_at IS NULL ORDER BY a.starts_at DESC LIMIT 100`),
    queryRows(`SELECT s.auction_id, p.user_id, p.name, p.blocked_at FROM live_participants p JOIN live_sessions s ON s.id = p.session_id
          WHERE s.status IN ('ready','live','paused') AND s.deleted_at IS NULL AND p.deleted_at IS NULL ORDER BY p.name LIMIT 500`),
  ]);
  const run = act.bind(null, lang);
  const button = (type: string, label: string, id: number) => (
    <form action={run}>
      <input type="hidden" name="type" value={type} />
      <input type="hidden" name="auctionId" value={id} />
      <button type="submit" className="nav-link">{label}</button>
    </form>
  );

  return (
    <div className="mx-auto grid max-w-6xl gap-5">
      <Notice message={message} />

      <Card title="Create auction room">
        <form action={run} className="grid gap-2 sm:grid-cols-2">
          <input type="hidden" name="type" value="create" />
          <input name="title" required maxLength={150} placeholder="Title" className={field} />
          <select name="userId" required className={field}>
            {auctioneers.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
          </select>
          <input name="location" required maxLength={150} placeholder="Location" className={field} />
          <input type="datetime-local" name="startsAt" required aria-label="Start date and time" className={field} />
          <textarea name="description" required placeholder="Description" className={`${field} sm:col-span-2`} />
          <button type="submit" className="btn justify-self-start">Create</button>
        </form>
        <p className="text-sm text-muted">The auctioneer then adds the banner, lots, starting prices and increments.</p>
      </Card>

      <Card title={`Auction rooms (${auctions.length})`}>
        {auctions.map((a) => {
          const open = ["ready", "live", "paused"].includes(a.status);
          return (
            <div key={a.id} className="grid gap-2 border-t border-border pt-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 break-words">
                  <b>{a.title}</b> · {a.full_name} · {eastAfricaDate.format(a.starts_at)} · {a.status ?? (a.published_at ? "published" : "draft")}
                </span>
                <div className="flex gap-3">
                  {!a.published_at && button("publish", "Publish", a.id)}
                  {a.published_at && !open && a.status !== "completed" && button("open", "Open room", a.id)}
                  {open && button("stop", "Stop room", a.id)}
                </div>
              </div>
              {clients.filter((c) => c.auction_id === a.id).map((c) => (
                <form key={c.user_id} action={run} className="flex justify-between gap-2 pl-4 text-sm">
                  <input type="hidden" name="type" value={c.blocked_at ? "unblock" : "block"} />
                  <input type="hidden" name="auctionId" value={a.id} />
                  <input type="hidden" name="userId" value={c.user_id} />
                  <span>{c.name}{c.blocked_at ? " (removed)" : ""}</span>
                  <button type="submit" className="nav-link">{c.blocked_at ? "Allow back" : "Remove"}</button>
                </form>
              ))}
            </div>
          );
        })}
      </Card>
    </div>
  );
}

export default function AdminAuctionsPage({ params, searchParams }: PageProps<"/[lang]/admin/auctions">) {
  return (
    <Suspense fallback={loading}>
      <Auctions params={params} searchParams={searchParams} />
    </Suspense>
  );
}
