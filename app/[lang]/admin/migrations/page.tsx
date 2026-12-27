import { connection } from "next/server";
import { Suspense } from "react";
import { getDictionary, type Dictionary } from "@/lib/i18n";
import { getStatus } from "@/lib/migrations";
import { RollbackForm, RunForm } from "./forms";

async function Panel({ t }: { t: Dictionary["migrations"] }) {
  await connection(); // Read the database on each visit, not at build time.
  const list = await getStatus().catch(() => null);
  if (!list) return <p role="alert" className="text-danger">{t.errors.database}</p>;

  return (
    <div className="space-y-6">
      <ul className="divide-y divide-border rounded-md border border-border">
        {list.map(({ id, done }) => (
          <li key={id} className="flex flex-wrap justify-between gap-2 p-4">
            <span className="break-all">{id}</span>
            <span className={done ? "text-success" : "text-muted"}>{done ? t.done : t.pending}</span>
          </li>
        ))}
      </ul>
      <RunForm t={t} />
      {process.env.NODE_ENV !== "production" && <RollbackForm t={t} />}
    </div>
  );
}

export default async function MigrationsPage({ params }: PageProps<"/[lang]/admin/migrations">) {
  const t = getDictionary((await params).lang).migrations;
  return (
    <section className="mx-auto max-w-xl">
      <h1 className="mb-8 font-display text-3xl">{t.title}</h1>
      <Suspense fallback={<div className="h-32 animate-pulse rounded-md bg-surface" />}>
        <Panel t={t} />
      </Suspense>
    </section>
  );
}
