import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import type { RowDataPacket } from "mysql2/promise";
import { Panel } from "@/components/auctioneer/widgets";
import { ChangePassword } from "@/components/auth/change-password";
import { getAuctioneer } from "@/lib/auctions";
import { getPool } from "@/lib/db";
import { getDictionary } from "@/lib/i18n";
import { loginHistory } from "@/lib/session";

async function Profile({ lang }: { lang: string }) {
  await connection();
  const user = await getAuctioneer();
  if (!user) notFound();

  const d = getDictionary(lang);
  const t = d.account;
  const [[details]] = await getPool().execute<RowDataPacket[]>("SELECT email, phone FROM users WHERE id = ?", [user.id]);
  const rows = await loginHistory(user.id);
  const ok = rows.filter((row) => row.success).length;
  const date = new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Dar_es_Salaam" });

  return (
    <div className="mx-auto grid max-w-5xl gap-4">
      <section className="rise overflow-hidden rounded-xl border border-border bg-background">
        <div className="hero h-24" />
        <div className="px-5 pb-5 sm:px-6">
          <span aria-hidden="true" className="-mt-8 grid size-16 place-content-center rounded-lg border-4 border-background bg-primary-strong font-display text-3xl text-on-primary">
            {user.name.charAt(0).toUpperCase()}
          </span>
          <h1 className="mt-3 break-words font-display text-3xl">{user.name}</h1>
          <dl className="mt-4 grid gap-3 sm:grid-cols-2">
            {[[t.email, details?.email], [d.auth.fields.phone, details?.phone]].map(([label, value]) => (
              <div key={label} className="rounded-lg bg-surface p-4">
                <dt className="text-xs font-bold uppercase tracking-wider text-muted">{label}</dt>
                <dd className="mt-1 break-words font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <ChangePassword lang={lang} />
      <Panel title={t.history}>
        <div className="mb-3 flex flex-wrap gap-2 text-sm font-semibold">
          <span className="rounded-md bg-success/10 px-3 py-1 text-success">{t.ok}: {ok}</span>
          <span className="rounded-md bg-danger/10 px-3 py-1 text-danger">{t.failed}: {rows.length - ok}</span>
        </div>
        <ul className="divide-y divide-border">
          {rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="font-semibold">{row.browser}, {row.device}</p>
                <p className="break-words text-sm text-muted">
                  {row.ip_address} · {row.location_status === "granted" ? `${row.latitude}, ${row.longitude}` : t.location[row.location_status as keyof typeof t.location]}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm text-muted">{date.format(row.created_at)}</span>
                <span className={`rounded-md px-2 py-0.5 text-xs font-bold ${row.success ? "bg-success/10 text-success" : "bg-danger/10 text-danger"}`}>
                  {row.success ? t.ok : t.failed}
                </span>
              </div>
            </li>
          ))}
        </ul>
      </Panel>
      <Link href={`/${lang}/auctioneer`} className="nav-link justify-self-start">{d.dashboard.home}</Link>
    </div>
  );
}

export default async function DashboardAccountPage({ params }: PageProps<"/[lang]/auctioneer/account">) {
  const { lang } = await params;
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-background" />}>
      <Profile lang={lang} />
    </Suspense>
  );
}
