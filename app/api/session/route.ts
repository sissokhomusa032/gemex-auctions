import { cookies } from "next/headers";
import { COOKIE, cookieOptions, getUser } from "@/lib/session";

// Called on every page visit: renews the 7-day session and tells the app bar who is signed in.
export async function POST() {
  try {
    const user = await getUser();
    const store = await cookies();
    const token = store.get(COOKIE)?.value;
    if (user && token) store.set(COOKIE, token, cookieOptions);
    else if (token) store.delete(COOKIE);
    return Response.json({ name: user?.name ?? null });
  } catch {
    return Response.json({ name: null }, { status: 500 });
  }
}
