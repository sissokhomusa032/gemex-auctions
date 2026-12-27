"use server";

import { refresh } from "next/cache";
import { rollbackLast, runMigrations } from "@/lib/migrations";
import type { Dictionary } from "@/lib/i18n";

export type Result = { error?: keyof Dictionary["migrations"]["errors"]; success?: boolean };

// No secret, by the owner's choice: anyone who opens the page can run pending migrations.
export async function run(_: Result, form: FormData): Promise<Result> {
  if (form.get("confirm") !== "on") return { error: "confirm" };
  try {
    const result = await runMigrations();
    refresh();
    return result === "success" ? { success: true } : { error: result };
  } catch {
    return { error: "database" };
  }
}

// Undoing a migration can drop tables, so it is never allowed in production.
export async function rollback(_: Result, form: FormData): Promise<Result> {
  if (process.env.NODE_ENV === "production") return { error: "failed" };
  if (form.get("confirm") !== "on") return { error: "confirm" };
  try {
    const result = await rollbackLast();
    refresh();
    return result === "success" ? {} : { error: result };
  } catch {
    return { error: "database" };
  }
}
