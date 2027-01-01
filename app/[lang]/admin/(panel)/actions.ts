"use server";

import type { RowDataPacket } from "mysql2/promise";
import { redirect } from "next/navigation";
import { getAdmin, queryRows } from "@/lib/admin";
import { announce } from "@/lib/announce";
import { publishAuctions, storeAuction } from "@/lib/auctions";
import { getPool } from "@/lib/db";
import { isLocale } from "@/lib/i18n";
import { changeSession, openSession } from "@/lib/live";
import { command } from "@/lib/room";
import { winnerStatuses } from "./statuses";

// The auctioneer who owns an auction. Admin actions run in that auctioneer's name.
async function owner(auctionId: number) {
  const [r]: RowDataPacket[] = await queryRows(
    "SELECT u.id, u.full_name FROM auctions a JOIN users u ON u.id = a.created_by WHERE a.id = ? AND a.deleted_at IS NULL", [auctionId]);
  return r ? { id: Number(r.id), name: String(r.full_name) } : null;
}

export async function act(lang: string, form: FormData) {
  const admin = await getAdmin();
  if (!admin) return;
  const text = (name: string) => String(form.get(name) ?? "").trim();
  const num = (name: string) => Number(form.get(name)) || 0;
  const type = text("type");
  let message = "Done";

  if (type === "create") {
    const [person] = await queryRows("SELECT id FROM users WHERE id = ? AND role = 'auctioneer' AND deleted_at IS NULL", [num("userId")]);
    // The form time is East Africa Time.
    const startsAt = new Date(`${text("startsAt")}:00+03:00`);
    const [title, description, location] = [text("title").slice(0, 150), text("description"), text("location").slice(0, 150)];
    if (person && title && description && location && startsAt > new Date()) {
      await storeAuction({ title, description, location, startsAt }, Number(person.id));
    } else message = "Fill every field and choose a future date.";
  } else if (type === "status") {
    if (winnerStatuses.includes(text("status"))) {
      await getPool().execute(
        `INSERT INTO winner_followups (result_id, status, created_by) VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE status = VALUES(status), updated_by = VALUES(created_by)`,
        [num("resultId"), text("status"), admin.id]);
    }
  } else {
    const auctionId = num("auctionId");
    const host = await owner(auctionId);
    if (!host) return;
    if (type === "publish") {
      if (await publishAuctions([auctionId], host.id)) message = "Not published: it needs a banner, and every lot needs a photo.";
    } else if (type === "open") {
      message = (await openSession(auctionId, host.id))
        ? "Room opened. The auctioneer now starts the camera from Go live." : "Publish the auction first. A completed auction cannot reopen.";
    } else {
      const [session] = await queryRows("SELECT id FROM live_sessions WHERE active_auction_id = ? AND deleted_at IS NULL", [auctionId]);
      if (!session) message = "This auction has no open room.";
      else if (type === "stop") {
        const result = await changeSession(Number(session.id), "end", host);
        if ("error" in result) message = "The room could not be stopped.";
        else await announce(Number(session.id));
      } else if (type === "block" || type === "unblock") {
        const ok = await command(Number(session.id), host.id, { type: "sessionBlock", userId: num("userId"), blocked: type === "block" });
        if (!ok) message = "The client could not be changed.";
      }
    }
  }
  redirect(`/${isLocale(lang) ? lang : "en"}/admin/${type === "status" ? "winners" : "auctions"}?message=${encodeURIComponent(message)}`);
}
