"use server";

import type { RowDataPacket } from "mysql2/promise";
import { setPassword } from "@/lib/accounts";
import { getPool } from "@/lib/db";
import { createSession, getUser, passwordMatches } from "@/lib/session";
import { isValid } from "@/lib/validation";

export type PasswordResult = "ok" | "current" | "weak" | "server";

export async function changeOwnPassword(current: string, next: string): Promise<PasswordResult> {
  const user = await getUser();
  if (!user) return "server";
  if (!isValid.password(String(next))) return "weak";
  try {
    const [rows] = await getPool().execute<RowDataPacket[]>("SELECT password_hash FROM users WHERE id = ?", [user.id]);
    if (!(await passwordMatches(String(current), String(rows[0]?.password_hash ?? "")))) return "current";
    await setPassword(user.id, next);
    await createSession(user.id);
    return "ok";
  } catch (error) {
    console.error("Password change failed:", (error as { code?: string }).code);
    return "server";
  }
}
