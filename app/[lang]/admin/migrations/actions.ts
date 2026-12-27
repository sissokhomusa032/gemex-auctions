"use server";

import { refresh } from "next/cache";
import { grantAccess, hasAccess, revokeAccess } from "@/lib/migration-access";
import { rollbackLast, runMigrations } from "@/lib/migrations";
import type { Dictionary } from "@/lib/i18n";

export type Result = { error?: keyof Dictionary["migrations"]["errors"]; success?: boolean };

export async function unlock(_: Result, form: FormData): Promise<Result> {
  const result = await grantAccess(String(form.get("key") ?? ""));
  if (result !== "ok") return { error: result };
  refresh();
  return {};
}

export async function run(_: Result, form: FormData): Promise<Result> {
  if (!(await hasAccess())) return { error: "session" };
  if (form.get("confirm") !== "on") return { error: "confirm" };
  try {
    const result = await runMigrations();
    refresh();
    return result === "success" ? { success: true } : { error: result };
  } catch {
    return { error: "database" };
  }
}

// Undoing a migration can drop tables, so it is only allowed outside production.
export async function rollback(_: Result, form: FormData): Promise<Result> {
  if (process.env.NODE_ENV === "production" || !(await hasAccess())) return { error: "session" };
  if (form.get("confirm") !== "on") return { error: "confirm" };
  try {
    const result = await rollbackLast();
    refresh();
    return result === "success" ? {} : { error: result };
  } catch {
    return { error: "database" };
  }
}

export async function lock() {
  await revokeAccess();
  refresh();
}
