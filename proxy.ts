import { NextResponse, type NextRequest } from "next/server";
import { isLocale } from "@/lib/i18n";

const COOKIE = "lang";

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  // The favicon (app/icon.tsx) has no file extension and must not get a language prefix.
  if (pathname === "/icon") return NextResponse.next();
  const first = pathname.split("/")[1];

  if (isLocale(first)) {
    const response = NextResponse.next();
    response.cookies.set(COOKIE, first, { path: "/", maxAge: 31536000, sameSite: "lax" });
    // Remember where a guest wanted to go, so it survives register, verify and password reset.
    const next = request.nextUrl.searchParams.get("next") ?? "";
    if (pathname === `/${first}/login` && /^\/(en|sw|zh)\/auctions\/[a-z0-9\-]+$/i.test(next)) {
      response.cookies.set("return_to", next, { path: "/", maxAge: 3600, sameSite: "lax", httpOnly: true, secure: process.env.NODE_ENV === "production" });
    }
    return response;
  }

  const saved = request.cookies.get(COOKIE)?.value ?? "";
  const lang = isLocale(saved) ? saved : "en";
  const path = pathname === "/" ? "" : pathname;
  return NextResponse.redirect(new URL(`/${lang}${path}${search}`, request.url));
}

export const config = { matcher: ["/((?!api|_next|.*\\..*).*)"] };
