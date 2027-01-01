import type { ReactNode } from "react";

export const field = "rounded-lg border border-border bg-background px-3 py-2";
export const eastAfricaDate = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Dar_es_Salaam" });
export const loading = <div className="h-64 animate-pulse rounded-xl bg-background" />;

export function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-3 rounded-2xl border border-border bg-background p-5">
      <h2 className="font-display text-xl">{title}</h2>
      {children}
    </section>
  );
}

// The result of the last admin action.
export function Notice({ message }: { message?: string | string[] }) {
  return typeof message === "string" ? <p role="status" className="rounded-lg border border-border bg-background p-3">{message}</p> : null;
}
