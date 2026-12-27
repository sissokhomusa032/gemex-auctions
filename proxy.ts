import { NextResponse, type NextRequest } from "next/server";
import { isLocale } from "@/lib/i18n";

const COOKIE = "lang";

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const first = pathname.split("/")[1];

  if (isLocale(first)) {
    const response = NextResponse.next();
    response.cookies.set(COOKIE, first, { path: "/", maxAge: 31536000, sameSite: "lax" });
    return response;
  }

  const saved = request.cookies.get(COOKIE)?.value ?? "";
  const lang = isLocale(saved) ? saved : "en";
  const path = pathname === "/" ? "" : pathname;
  return NextResponse.redirect(new URL(`/${lang}${path}${search}`, request.url));
}

export const config = { matcher: ["/((?!api|_next|.*\\..*).*)"] };
