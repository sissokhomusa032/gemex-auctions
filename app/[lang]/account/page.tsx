import { redirect } from "next/navigation";
import { connection } from "next/server";
import { ChangePassword } from "@/components/auth/change-password";
import { getAuctioneer } from "@/lib/auctions";
import { Suspense } from "react";
import { getDictionary } from "@/lib/i18n";
import { getUser, loginHistory } from "@/lib/session";

async function Account({ lang }: { lang: string }) {
  await connection();
  const t = getDictionary(lang).account;
  const user = await getUser();
  if (!user) redirect(`/${lang}/login?next=/${lang}/account`);
  // Auctioneers see their account inside the dashboard.
  if (await getAuctioneer()) redirect(`/${lang}/auctioneer/account`);

  const rows = await loginHistory(user.id);
  const date = new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Dar_es_Salaam" });

  return (
    <>
      <h1 className="font-display text-3xl">{user.name}</h1>
      <div className="mt-6"><ChangePassword lang={lang} /></div>
      <h2 className="mb-3 mt-8 text-lg font-semibold">{t.history}</h2>
      <ul className="divide-y divide-border rounded-xl border border-border">
        {rows.map((row) => (
          <li key={row.id} className="flex flex-wrap justify-between gap-2 p-4">
            <div>
              <p>{date.format(row.created_at)}</p>
              <p className="text-sm text-muted">{row.browser}, {row.device}, {row.ip_address}</p>
              <p className="text-sm text-muted">
                {row.location_status === "granted" ? `${row.latitude}, ${row.longitude}` : t.location[row.location_status as keyof typeof t.location]}
              </p>
            </div>
            <span className={row.success ? "text-success" : "text-danger"}>{row.success ? t.ok : t.failed}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

export default async function AccountPage({ params }: PageProps<"/[lang]/account">) {
  const { lang } = await params;
  return (
    <section className="mx-auto max-w-2xl">
      <Suspense fallback={<div className="h-64 animate-pulse rounded-xl bg-surface" />}>
        <Account lang={lang} />
      </Suspense>
    </section>
  );
}
