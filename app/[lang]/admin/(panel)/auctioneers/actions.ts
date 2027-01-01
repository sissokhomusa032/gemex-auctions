"use server";

import { getAdmin } from "@/lib/admin";
import { createAuctioneer, deactivateAuctioneers, restoreAuctioneers, updateAuctioneer } from "@/lib/auctioneers";
import { clean, isValid, type Field } from "@/lib/validation";

export type SaveAuctioneer = "ok" | "exists" | "missing" | "server" | Field;
export type AuctioneerChange = "done" | "partial" | "failed";

const isId = (value: number) => Number.isSafeInteger(value) && value > 0;
const log = (what: string, error: unknown) => console.error(`${what} failed:`, (error as { code?: string }).code);

// id 0 creates a new auctioneer.
export async function saveAuctioneer(id: number, form: FormData): Promise<SaveAuctioneer> {
  const admin = await getAdmin();
  if (!admin) return "server";
  const read = (name: Field) => clean[name](String(form.get(name) ?? ""));
  const values = { name: read("name"), email: read("email"), phone: read("phone"), nida: read("nida") };
  const password = read("password");
  const checked = { ...values, ...(id ? {} : { password }) };
  const bad = (Object.keys(checked) as (keyof typeof checked)[]).find((name) => !isValid[name](checked[name]!));
  if (bad) return bad;
  try {
    if (!id) return await createAuctioneer(values, password, admin.id);
    return isId(id) ? await updateAuctioneer(id, values, admin.id) : "missing";
  } catch (error) {
    log("Auctioneer save", error);
    return "server";
  }
}

export async function changeAuctioneers(action: "deactivate" | "restore", ids: number[]): Promise<AuctioneerChange> {
  const admin = await getAdmin();
  if (!admin || !Array.isArray(ids) || !ids.length || ids.length > 1000 || !ids.every(isId)) return "failed";
  try {
    if (action === "deactivate") return (await deactivateAuctioneers(ids, admin.id)) < ids.length ? "partial" : "done";
    if (action === "restore") return (await restoreAuctioneers(ids, admin.id)) < ids.length ? "partial" : "done";
  } catch (error) {
    log("Auctioneer change", error);
  }
  return "failed";
}
