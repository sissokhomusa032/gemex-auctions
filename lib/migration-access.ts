import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { connection } from "next/server";

const COOKIE = "migration_access";
const WINDOW = 15 * 60 * 1000;
const attempts = { count: 0, since: 0 };

const minLength = () => (process.env.NODE_ENV === "production" ? 16 : 8);
const secret = () => process.env.MIGRATION_SECRET ?? "";
const sign = (value: string) => createHmac("sha256", secret()).update(value).digest("hex");
const same = (a: string, b: string) =>
  timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());

export async function hasAccess() {
  await connection(); // Date.now() below needs a real request.
  const [expires = "", signature = ""] = ((await cookies()).get(COOKIE)?.value ?? "").split(".");
  return secret().length >= minLength() && Number(expires) > Date.now() && same(signature, sign(expires));
}

export async function grantAccess(key: string): Promise<"ok" | "config" | "key" | "limit"> {
  if (secret().length < minLength()) return "config";
  if (Date.now() - attempts.since > WINDOW) Object.assign(attempts, { count: 0, since: Date.now() });
  if (attempts.count >= 5) return "limit";
  if (!same(key, secret())) {
    attempts.count++;
    return "key";
  }
  attempts.count = 0;
  const expires = String(Date.now() + WINDOW);
  (await cookies()).set(COOKIE, `${expires}.${sign(expires)}`, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: WINDOW / 1000,
  });
  return "ok";
}

export async function revokeAccess() {
  (await cookies()).delete(COOKIE);
}
