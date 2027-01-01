"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { createAccount, pendingToken, readPending, resendWait, sendCode, verifyCode } from "@/lib/accounts";
import { sendWelcome } from "@/lib/email-account";
import type { Dictionary } from "@/lib/i18n";
import { isLocale } from "@/lib/i18n";
import { createSession } from "@/lib/session";
import { clean, isValid, safeNext, type Field } from "@/lib/validation";

export type State = {
  error?: keyof Dictionary["auth"]["errors"];
  notice?: "sent";
  values?: Record<string, string>;
};

const langOf = (form: FormData) => {
  const lang = String(form.get("lang"));
  return isLocale(lang) ? lang : "en";
};
const pendingUser = async () => readPending((await cookies()).get("pending_user")?.value ?? "");

export async function register(_: State, form: FormData): Promise<State> {
  const read = (name: Field) => clean[name](String(form.get(name) ?? ""));
  const values = { name: read("name"), phone: read("phone"), email: read("email"), nida: read("nida") };
  const password = read("password");
  const fail = (error: State["error"]) => ({ error, values });

  const all = { ...values, password };
  const bad = (["name", "phone", "email", "nida", "password"] as Field[]).find((name) => !isValid[name](all[name]));
  if (bad) return fail(bad);
  if (form.get("terms") !== "on" || form.get("truth") !== "on") return fail("consent");

  const lang = langOf(form);
  try {
    const ip = ((await headers()).get("x-forwarded-for") ?? "unknown").split(",")[0].trim().slice(0, 45);
    const id = await createAccount({ ...values, password, ip });
    if (id === "exists") return fail("exists");
    if (id === "limit") return fail("tooMany");
    (await cookies()).set("pending_user", pendingToken(id), {
      httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 1800,
    });
    await sendCode(id, lang);
    // Kept for the redirect after the code is confirmed.
    const next = safeNext(String(form.get("next") ?? ""));
    if (next) (await cookies()).set("return_to", next, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 3600 });
  } catch (error) {
    console.error("Registration failed:", (error as { code?: string }).code);
    return fail("server");
  }
  redirect(`/${lang}/verify-email`);
}

export async function verify(_: State, form: FormData): Promise<State> {
  const id = await pendingUser();
  if (!id) return { error: "session" };
  const code = String(form.get("code") ?? "").trim();
  if (!/^\d{6}$/.test(code)) return { error: "wrong" };
  const result = await verifyCode(id, code);
  if (result !== "ok") return { error: result };
  const jar = await cookies();
  jar.delete("pending_user");

  // The password was checked before the code was sent, so sign in and go back to the saved auction.
  const lang = langOf(form);
  // Sent after the reply, so registration never waits for the mail server.
  after(() => sendWelcome(id, lang));
  const saved = jar.get("return_to")?.value ?? "";
  let target = safeNext(saved) || `/${lang}/account`;
  try {
    await createSession(id);
    jar.delete("return_to");
  } catch (error) {
    console.error("Sign-in after verification failed:", (error as { code?: string }).code);
    target = `/${lang}/login?next=${encodeURIComponent(target)}`;
  }
  redirect(target);
}

export async function waitTime(): Promise<number> {
  const id = await pendingUser();
  return id ? resendWait(id) : 0;
}

export async function resend(_: State, form: FormData): Promise<State> {
  const id = await pendingUser();
  if (!id) return { error: "session" };
  const result = await sendCode(id, langOf(form));
  return result === "sent" ? { notice: "sent" } : { error: result };
}
