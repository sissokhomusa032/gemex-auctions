import type { RowDataPacket } from "mysql2/promise";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { AdminShell } from "@/components/admin/shell";
import { getAdmin } from "@/lib/admin";
import { announce } from "@/lib/announce";
import { publishAuctions, storeAuction } from "@/lib/auctions";
import { getPool } from "@/lib/db";
import { changeSession, openSession } from "@/lib/live";
import { command } from "@/lib/room";

const statuses = ["waiting", "paid", "collected", "sent"];
const rows = async (sql: string, values: (string | number)[] = []) =>
  (await getPool().execute<RowDataPacket[]>(sql, values))[0];

// The auctioneer who owns an auction. Admin actions run in that auctioneer's name.
async function owner(auctionId: number) {
  const [r] = await rows(
    "SELECT u.id, u.full_name FROM auctions a JOIN users u ON u.id = a.created_by WHERE a.id = ? AND a.deleted_at IS NULL", [auctionId]);
  return r ? { id: Number(r.id), name: String(r.full_name) } : null;
}

async function act(lang: string, form: FormData) {
  "use server";
  const admin = await getAdmin();
  if (!admin) return;
  const text = (name: string) => String(form.get(name) ?? "").trim();
  const num = (name: string) => Number(form.get(name)) || 0;
  const type = text("type");
  let message = "Done";

  if (type === "hire") {
    const [result] = await getPool().execute(
      "UPDATE users SET role = 'auctioneer', updated_by = ? WHERE email = ? AND role <> 'admin' AND email_verified_at IS NOT NULL AND deleted_at IS NULL",
      [admin.id, text("email").toLowerCase()]);
    if (!(result as { affectedRows: number }).affectedRows) message = "No verified account has that email. Ask them to register first.";
  } else if (type === "remove") {
    await getPool().execute("UPDATE users SET role = 'user', updated_by = ? WHERE id = ? AND role = 'auctioneer'", [admin.id, num("userId")]);
  } else if (type === "create") {
    const [person] = await rows("SELECT id FROM users WHERE id = ? AND role = 'auctioneer' AND deleted_at IS NULL", [num("userId")]);
    // The form time is East Africa Time.
    const startsAt = new Date(`${text("startsAt")}:00+03:00`);
    const [title, description, location] = [text("title").slice(0, 150), text("description"), text("location").slice(0, 150)];
    if (person && title && description && location && startsAt > new Date()) {
      await storeAuction({ title, description, location, startsAt }, Number(person.id));
    } else message = "Fill every field and choose a future date.";
  } else if (type === "status") {
    if (statuses.includes(text("status"))) {
      await getPool().execute(
        `INSERT INTO winner_followups (result_id, status, created_by) VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE status = VALUES(status), updated_by = VALUES(created_by)`,
        [num("resultId"), text("status"), admin.id]);
    }
  } else {
    const auctionId = num("auctionId");
    const host = await owner(auctionId);
    if (!host) return;
    if (type === "publish") {
      if (await publishAuctions([auctionId], host.id)) message = "Not published: it needs a banner, and every lot needs a photo.";
    } else if (type === "open") {
      message = (await openSession(auctionId, host.id))
        ? "Room opened. The auctioneer now starts the camera from Go live." : "Publish the auction first. A completed auction cannot reopen.";
    } else {
      const [session] = await rows(
        "SELECT id FROM live_sessions WHERE active_auction_id = ? AND deleted_at IS NULL", [auctionId]);
      if (!session) message = "This auction has no open room.";
      else if (type === "stop") {
        const result = await changeSession(Number(session.id), "end", host);
        if ("error" in result) message = "The room could not be stopped.";
        else await announce(Number(session.id));
      } else if (type === "block" || type === "unblock") {
        const ok = await command(Number(session.id), host.id, { type: "sessionBlock", userId: num("userId"), blocked: type === "block" });
        if (!ok) message = "The client could not be changed.";
      }
    }
  }
  redirect(`/${lang}/admin?message=${encodeURIComponent(message)}`);
}

const field = "rounded-lg border border-border bg-background px-3 py-2";

function Card({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="grid scroll-mt-4 gap-3 rounded-2xl border border-border bg-background p-5">
      <h2 className="font-display text-xl">{title}</h2>
      {children}
    </section>
  );
}

async function Dashboard({ params, searchParams }: { params: Promise<{ lang: string }>; searchParams: Promise<{ message?: string | string[] }> }) {
  await connection();
  const { lang } = await params;
  const admin = await getAdmin();
  if (!admin) redirect(`/${lang}/login?next=/${lang}/admin`);
  const { message } = await searchParams;
  const [auctioneers, auctions, clients, winners] = await Promise.all([
    rows("SELECT id, full_name, email FROM users WHERE role = 'auctioneer' AND deleted_at IS NULL ORDER BY full_name"),
    rows(`SELECT a.id, a.title, a.starts_at, a.published_at, u.full_name,
            (SELECT s.status FROM live_sessions s WHERE s.auction_id = a.id AND s.deleted_at IS NULL ORDER BY s.id DESC LIMIT 1) AS status
          FROM auctions a JOIN users u ON u.id = a.created_by WHERE a.deleted_at IS NULL ORDER BY a.starts_at DESC LIMIT 100`),
    rows(`SELECT s.auction_id, p.user_id, p.name, p.blocked_at FROM live_participants p JOIN live_sessions s ON s.id = p.session_id
          WHERE s.status IN ('ready','live','paused') AND s.deleted_at IS NULL AND p.deleted_at IS NULL ORDER BY p.name LIMIT 500`),
    rows(`SELECT w.id, w.amount, u.full_name, u.phone, a.title, f.status FROM live_lot_results w
          JOIN users u ON u.id = w.winner_user_id JOIN auctions a ON a.id = w.auction_id
          LEFT JOIN winner_followups f ON f.result_id = w.id AND f.deleted_at IS NULL
          WHERE w.deleted_at IS NULL ORDER BY w.id DESC LIMIT 100`),
  ]);
  const run = act.bind(null, lang);
  const date = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Dar_es_Salaam" });
  const button = (type: string, label: string, name: string, id: number) => (
    <form action={run}>
      <input type="hidden" name="type" value={type} />
      <input type="hidden" name={name} value={id} />
      <button type="submit" className="nav-link">{label}</button>
    </form>
  );

  return (
    <AdminShell lang={lang} name={admin.name}>
    <div className="mx-auto grid max-w-6xl gap-5">
      {typeof message === "string" && <p role="status" className="rounded-lg border border-border bg-background p-3">{message}</p>}

      <section id="overview" className="grid scroll-mt-4 grid-cols-2 gap-3 lg:grid-cols-4">
        {([
          ["Auctioneers", auctioneers.length, "auctioneers"],
          ["Auctions", auctions.length, "rooms"],
          ["Open rooms", auctions.filter((a) => ["ready", "live", "paused"].includes(a.status)).length, "rooms"],
          ["Winners", winners.length, "winners"],
        ] as const).map(([label, value, target]) => (
          <a key={label} href={`#${target}`} className="rounded-2xl border border-border bg-background p-5 hover:border-primary">
            <span className="block text-sm text-muted">{label}</span>
            <span className="mt-1 block font-display text-3xl text-primary-strong">{value}</span>
          </a>
        ))}
      </section>

      <Card id="auctioneers" title={`Auctioneers (${auctioneers.length})`}>
        <form action={run} className="flex flex-wrap gap-2">
          <input type="hidden" name="type" value="hire" />
          <input type="email" name="email" required placeholder="Email of a registered user" className={field} />
          <button type="submit" className="btn">Add auctioneer</button>
        </form>
        {auctioneers.map((p) => (
          <div key={p.id} className="flex flex-wrap justify-between gap-2 border-t border-border pt-2">
            <span className="break-all">{p.full_name} · {p.email}</span>
            {button("remove", "Remove", "userId", p.id)}
          </div>
        ))}
      </Card>

      <Card id="create" title="Create auction room">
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

      <Card id="rooms" title={`Auction rooms (${auctions.length})`}>
        {auctions.map((a) => {
          const open = ["ready", "live", "paused"].includes(a.status);
          return (
            <div key={a.id} className="grid gap-2 border-t border-border pt-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 break-words">
                  <b>{a.title}</b> · {a.full_name} · {date.format(a.starts_at)} · {a.status ?? (a.published_at ? "published" : "draft")}
                </span>
                <div className="flex gap-3">
                  {!a.published_at && button("publish", "Publish", "auctionId", a.id)}
                  {a.published_at && !open && a.status !== "completed" && button("open", "Open room", "auctionId", a.id)}
                  {open && button("stop", "Stop room", "auctionId", a.id)}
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

      <Card id="winners" title="Winners">
        {!winners.length && <p className="text-muted">No winners yet.</p>}
        {winners.map((w) => (
          <form key={w.id} action={run} className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2">
            <input type="hidden" name="type" value="status" />
            <input type="hidden" name="resultId" value={w.id} />
            <span>{w.full_name} · {w.phone ?? "—"} · {w.title} · TZS {Number(w.amount).toLocaleString("en-US")}</span>
            <span className="flex gap-2">
              <select name="status" defaultValue={w.status ?? "waiting"} aria-label="Winner status" className={field}>
                {statuses.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <button type="submit" className="btn">Save</button>
            </span>
          </form>
        ))}
      </Card>
    </div>
    </AdminShell>
  );
}

export default function AdminPage({ params, searchParams }: PageProps<"/[lang]/admin">) {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-xl bg-surface" />}>
      <Dashboard params={params} searchParams={searchParams} />
    </Suspense>
  );
}
