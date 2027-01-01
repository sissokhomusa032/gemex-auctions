"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";
import { mailJob, planReminders, queueCancelled, queueNew, queueScheduleChange } from "@/lib/mail-queue";
import { isAdmin } from "@/lib/admin";
import { assignAuction, getAdminAuction, listAuctioneers, lotHasBids } from "@/lib/admin-auctions";
import { adminLocked, getAuction, getAuctioneer, publishAuctions, removeAuctions, storeAuction, unpublishAuction } from "@/lib/auctions";
import type { RowDataPacket } from "mysql2/promise";
import { getPool } from "@/lib/db";
import { isLocale } from "@/lib/i18n";
import { categoryExists, getLot, removeLot, storeLot } from "@/lib/lots";
import { findMedia, moveMedia, removeMedia, setPrimary } from "@/lib/media";

export type AuctionValues = { title: string; description: string; location: string; date: string; time: string };
export type SaveResult = { id: number } | { error: "invalid" | "server" };
export type ChangeResult = "done" | "partial" | "failed";
export type MediaAction = "primary" | "earlier" | "later" | "remove";

const isId = (value: number) => Number.isSafeInteger(value) && value > 0;
const log = (what: string, error: unknown) => console.error(`${what} failed:`, (error as { code?: string }).code);

// True for an auction of this auctioneer that is now deleted.
async function ownsDeleted(id: number, userId: number) {
  const [rows] = await getPool().execute<RowDataPacket[]>(
    "SELECT id FROM auctions WHERE id = ? AND created_by = ? AND deleted_at IS NOT NULL", [id, userId]);
  return rows.length > 0;
}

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
    if (action === "publish") {
      const left = await publishAuctions(ids, user.id);
      after(() => mailJob(async () => { await queueNew(ids); await planReminders(); }));
      return left ? "partial" : "done";
    }
    if (action === "delete") {
      await removeAuctions(ids, user.id);
      // Only the auctioneer's own auctions, so subscribers of others are never told anything.
      const owned: number[] = [];
      for (const id of ids) if (await ownsDeleted(id, user.id)) owned.push(id);
      after(() => mailJob(async () => { await queueCancelled(owned); await planReminders(); }));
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
    after(() => mailJob(planReminders));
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
    const before = id ? await getAuction(id, user.id) : null;
    if (id && !before) return { error: "invalid" };
    // Only an administrator may choose the assigned auctioneer. The admin forms send ownerId.
    const admin = await isAdmin(user.id);
    if (admin && id && (await adminLocked(id, user.id))) return { error: "invalid" };
    let ownerId = 0;
    if (admin && form.has("ownerId")) {
      const chosen = Number(text("ownerId") || 0);
      const current = id ? await getAdminAuction(id) : null;
      if (chosen && chosen !== current?.ownerId) {
        // A new owner must be a registered auctioneer, and live history cannot move.
        if (current?.hasSessions || !(await listAuctioneers()).some((p) => p.id === chosen)) return { error: "invalid" };
        ownerId = chosen;
      }
      if (!id && !ownerId) return { error: "invalid" };
    }
    // A new auction is created under the auctioneer at once, so it is never left with the administrator.
    const saved = await storeAuction({ ...values, startsAt }, !id && ownerId ? ownerId : user.id, id || undefined);
    if (ownerId) await assignAuction(saved, ownerId, user.id);
    if (before && before.published && before.startsAt.getTime() !== startsAt.getTime()) {
      after(() => mailJob(async () => { await queueScheduleChange(saved, before.startsAt); await planReminders(); }));
    }
    return { id: saved };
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
        (await adminLocked(auctionId, user.id))) return { error: "invalid" };
    const old = id ? await getLot(auctionId, id, "en") : null;
    if (id && !old) return { error: "invalid" };
    // An administrator cannot change the prices of a lot that already has bids.
    if (old && (old.startingPrice !== Number(text("startingPrice")) || old.bidIncrement !== Number(text("bidIncrement"))) &&
        (await isAdmin(user.id)) && (await lotHasBids(id))) return { error: "invalid" };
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
    if (await adminLocked(auctionId, user.id)) return "failed";
    if ((await isAdmin(user.id)) && (await lotHasBids(lotId))) return "failed";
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
    if (!media || (media.ownerId !== user.id && !(await isAdmin(user.id)))) return "failed";
    if (await adminLocked(media.auctionId, user.id)) return "failed";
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
