"use server";

import { after } from "next/server";
import { findUserId, sendCode, setPassword, verifyCode } from "@/lib/accounts";
import { isLocale, type Dictionary } from "@/lib/i18n";
import { clean, isValid } from "@/lib/validation";

export type ResetState = { step: "email" | "code" | "done"; error?: keyof Dictionary["reset"]["errors"] };

export async function requestCode(_: ResetState, form: FormData): Promise<ResetState> {
  const lang = String(form.get("lang"));
  const email = clean.email(String(form.get("email") ?? ""));
  if (!isValid.email(email)) return { step: "email", error: "email" };
  try {
    const id = await findUserId(email);
    // Sent after the reply, so the answer does not show whether the email has an account.
    if (id) after(() => sendCode(id, isLocale(lang) ? lang : "en", true).catch(() => console.error("Reset mail failed")));
  } catch (error) {
    console.error("Reset failed:", (error as { code?: string }).code);
    return { step: "email", error: "server" };
  }
  return { step: "code" };
}

export async function changePassword(_: ResetState, form: FormData): Promise<ResetState> {
  const email = clean.email(String(form.get("email") ?? ""));
  const code = String(form.get("code") ?? "").trim();
  const password = String(form.get("password") ?? "");
  // Check the password first, so a weak one does not use up the code.
  if (!isValid.password(password)) return { step: "code", error: "password" };
  if (!/^\d{6}$/.test(code)) return { step: "code", error: "code" };
  try {
    const id = await findUserId(email);
    if (!id || (await verifyCode(id, code)) !== "ok") return { step: "code", error: "code" };
    await setPassword(id, password);
  } catch (error) {
    console.error("Reset failed:", (error as { code?: string }).code);
    return { step: "code", error: "server" };
  }
  return { step: "done" };
}
