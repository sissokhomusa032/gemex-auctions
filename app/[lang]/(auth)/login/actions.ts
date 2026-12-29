"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { pendingToken, sendCode } from "@/lib/accounts";
import { isAdmin } from "@/lib/admin";
import { isAuctioneer } from "@/lib/auctions";
import { isLocale, type Dictionary } from "@/lib/i18n";
import { createSession, destroySession, login } from "@/lib/session";

export type LoginState = { error?: keyof Dictionary["account"]["errors"]; email?: string };

export async function signIn(_: LoginState, form: FormData): Promise<LoginState> {
  const text = (name: string) => String(form.get(name) ?? "");
  const lang = isLocale(text("lang")) ? text("lang") : "en";
  const email = text("email").trim().toLowerCase().slice(0, 190);
  const password = text("password");
  if (!email || !password || password.length > 128) return { error: "invalid", email };

  const status = ["granted", "denied", "unavailable"].includes(text("locationStatus")) ? text("locationStatus") : "not_answered";
  const coordinate = (name: string, max: number) => {
    const value = Number(text(name));
    return status === "granted" && text(name) && Math.abs(value) <= max ? value : null;
  };
  // Only same-site paths are accepted, so the link cannot send people to another website.
  const next = text("next");
  let target = /^\/(en|sw|zh)(\/[a-z0-9\-/]*)?$/i.test(next) ? next : `/${lang}/account`;
  // The auction saved before registering or resetting the password, if the link no longer carries it.
  const saved = (await cookies()).get("return_to")?.value ?? "";
  if (!next && /^\/(en|sw|zh)\/auctions\/[a-z0-9\-]+$/i.test(saved)) target = saved;

  try {
    const h = await headers();
    const result = await login({
      email, password,
      ip: (h.get("x-forwarded-for") ?? "unknown").split(",")[0].trim().slice(0, 45),
      userAgent: h.get("user-agent") ?? "",
      locationStatus: status, latitude: coordinate("latitude", 90), longitude: coordinate("longitude", 180),
    });
    if (!("userId" in result)) return { error: result.status, email };
    if (result.status === "ok") {
      await createSession(result.userId);
      (await cookies()).delete("return_to");
      // Auctioneers always land in the dashboard.
      if (await isAdmin(result.userId)) {
        // Admins land on the admin dashboard, unless the link asked for another page.
        if (!next) target = `/${lang}/admin`;
      } else if ((await isAuctioneer(result.userId)) && !/^\/(en|sw|zh)\/auctioneer(\/|$)/i.test(target)) target = `/${lang}/auctioneer`;
    } else {
      (await cookies()).set("pending_user", pendingToken(result.userId), {
        httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 1800,
      });
      await sendCode(result.userId, lang);
      target = `/${lang}/verify-email`;
    }
  } catch (error) {
    console.error("Login failed:", (error as { code?: string }).code);
    return { error: "server", email };
  }
  redirect(target);
}

export async function logout() {
  await destroySession();
}
