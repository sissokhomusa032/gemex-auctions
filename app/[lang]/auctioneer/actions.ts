"use server";

import { redirect } from "next/navigation";
import { getAuction, getAuctioneer, publishAuctions, removeAuctions, storeAuction, unpublishAuction } from "@/lib/auctions";
import { isLocale } from "@/lib/i18n";
import { categoryExists, getLot, removeLot, storeLot } from "@/lib/lots";
import { findMedia, moveMedia, removeMedia, setPrimary } from "@/lib/media";

export type AuctionValues = { title: string; description: string; location: string; date: string; time: string };
export type SaveResult = { id: number } | { error: "invalid" | "server" };
export type ChangeResult = "done" | "partial" | "failed";
export type MediaAction = "primary" | "earlier" | "later" | "remove";

const isId = (value: number) => Number.isSafeInteger(value) && value > 0;
const log = (what: string, error: unknown) => console.error(`${what} failed:`, (error as { code?: string }).code);

// Every action checks the signed-in auctioneer again on the server.
async function auctioneer(lang: string) {
  const user = await getAuctioneer();
  const safe = isLocale(lang) ? lang : "en";
  if (!user) redirect(`/${safe}/login?next=/${safe}/auctioneer`);
  return user;
}

export async function changeAuctions(action: "publish" | "delete", ids: number[]): Promise<ChangeResult> {
  const user = await getAuctioneer();
  if (!user || !Array.isArray(ids) || !ids.length || ids.length > 1000 || !ids.every(isId)) return "failed";
  try {
    if (action === "publish") return (await publishAuctions(ids, user.id)) ? "partial" : "done";
    if (action === "delete") {
      await removeAuctions(ids, user.id);
      return "done";
    }
  } catch (error) {
    log("Auction change", error);
  }
  return "failed";
}

export async function setPublished(id: number, published: boolean): Promise<ChangeResult> {
  if (published) return changeAuctions("publish", [id]);
  const user = await getAuctioneer();
  if (!user || !isId(id)) return "failed";
  try {
    await unpublishAuction(id, user.id);
    return "done";
  } catch (error) {
    log("Unpublish", error);
    return "failed";
  }
}

export async function saveAuction(form: FormData): Promise<SaveResult> {
  const text = (name: string) => String(form.get(name) ?? "").trim();
  const user = await auctioneer(text("lang"));
  const values: AuctionValues = {
    title: text("title"), description: text("description"), location: text("location"), date: text("date"), time: text("time"),
  };
  // The form uses East Africa Time (UTC+3, no daylight saving).
  const startsAt = new Date(`${values.date}T${values.time}:00+03:00`);
  const id = Number(text("id") || 0);
  if (!values.title || values.title.length > 150 || !values.description || values.description.length > 5000 ||
      !values.location || values.location.length > 150 || Number.isNaN(startsAt.getTime()) || (id && !isId(id))) {
    return { error: "invalid" };
  }
  try {
    if (id && !(await getAuction(id, user.id))) return { error: "invalid" };
    return { id: await storeAuction({ ...values, startsAt }, user.id, id || undefined) };
  } catch (error) {
    log("Auction save", error);
    return { error: "server" };
  }
}

export async function saveLot(form: FormData): Promise<SaveResult> {
  const text = (name: string) => String(form.get(name) ?? "").trim();
  const user = await auctioneer(text("lang"));
  const auctionId = Number(text("auctionId"));
  const id = Number(text("id") || 0);
  const categoryId = Number(text("categoryId"));
  const name = text("name");
  const description = text("description");
  const specifications = text("specifications");
  const money = (value: string) => /^[1-9]\d{0,12}$/.test(value);
  if (!isId(auctionId) || !isId(categoryId) || (id && !isId(id)) || !name || name.length > 150 || !description ||
      description.length > 5000 || specifications.length > 5000 || !money(text("startingPrice")) || !money(text("bidIncrement"))) {
    return { error: "invalid" };
  }
  try {
    if (!(await getAuction(auctionId, user.id)) || !(await categoryExists(categoryId)) ||
        (id && !(await getLot(auctionId, id, "en")))) return { error: "invalid" };
    const saved = await storeLot(auctionId, {
      name, categoryId, description, specifications,
      startingPrice: Number(text("startingPrice")), bidIncrement: Number(text("bidIncrement")),
    }, user.id, id || undefined);
    return { id: saved };
  } catch (error) {
    log("Lot save", error);
    return { error: "server" };
  }
}

export async function deleteLot(auctionId: number, lotId: number): Promise<ChangeResult> {
  const user = await getAuctioneer();
  if (!user || !isId(auctionId) || !isId(lotId) || !(await getAuction(auctionId, user.id))) return "failed";
  try {
    await removeLot(auctionId, lotId, user.id);
    return "done";
  } catch (error) {
    log("Lot delete", error);
    return "failed";
  }
}

export async function changeMedia(mediaId: number, action: MediaAction): Promise<ChangeResult> {
  const user = await getAuctioneer();
  if (!user || !isId(mediaId)) return "failed";
  try {
    const media = await findMedia(mediaId);
    if (!media || media.ownerId !== user.id) return "failed";
    if (action === "remove") await removeMedia(mediaId, user.id);
    else if (!media.lotId) return "failed";
    else if (action === "primary" && media.mime.startsWith("image/")) await setPrimary(media.lotId, mediaId, user.id);
    else if (action === "earlier" || action === "later") await moveMedia(media.lotId, mediaId, action === "earlier" ? -1 : 1, user.id);
    else return "failed";
    return "done";
  } catch (error) {
    log("Media change", error);
    return "failed";
  }
}
