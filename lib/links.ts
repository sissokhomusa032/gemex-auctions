import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

type Kind = "win" | "unsub" | "invite" | "news";

const sign = (kind: Kind, id: number, extra: string) => {
  const key = Buffer.from(process.env.DATA_KEY ?? "", "base64");
  if (key.length !== 32) throw new Error("DATA_KEY is not configured");
  return createHmac("sha256", key).update(`link:${kind}:${id}:${extra}`).digest("hex").slice(0, 40);
};

export const linkToken = (kind: Kind, id: number, extra = "") => `${id}-${sign(kind, id, extra)}`;

export const tokenId = (token: string) => {
  const match = /^(\d{1,15})-[0-9a-f]{40}$/.exec(token);
  return match ? Number(match[1]) : null;
};

export function validToken(kind: Kind, token: string, extra = "") {
  const id = tokenId(token);
  if (id === null) return false;
  const good = Buffer.from(linkToken(kind, id, extra));
  const given = Buffer.from(token);
  return good.length === given.length && timingSafeEqual(good, given);
}

export const appUrl = () => {
  const url = (process.env.APP_URL ?? "").replace(/\/+$/, "");
  if (!url) throw new Error("APP_URL is not configured");
  return url;
};
