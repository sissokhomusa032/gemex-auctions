"use server";

import { after } from "next/server";
import { getAdmin } from "@/lib/admin";
import { getAdminAuction, type State } from "@/lib/admin-auctions";
import { publishAuctions, removeAuctions, unpublishAuction } from "@/lib/auctions";
import { mailJob, planReminders, queueCancelled, queueNew } from "@/lib/mail-queue";

export type AdminAction = "publish" | "unpublish" | "cancel";

const allowed: Record<AdminAction, State[]> = {
  publish: ["draft"], unpublish: ["published", "upcoming"], cancel: ["draft", "published", "upcoming"],
};

// Each auction is checked again on the server. An open live room must be stopped first.
export async function adminChange(action: AdminAction, ids: number[]) {
  const admin = await getAdmin();
  const result = { done: 0, skipped: 0 };
  if (!admin || !Object.hasOwn(allowed, action) || !Array.isArray(ids) || ids.length > 100) return { done: 0, skipped: -1 };
  const changed: number[] = [];
  for (const id of new Set(ids)) {
    if (!Number.isSafeInteger(id) || id < 1) continue;
    try {
      const auction = await getAdminAuction(id);
      if (!auction || !allowed[action].includes(auction.state) || (action !== "publish" && auction.roomOpen)) {
        result.skipped++;
        continue;
      }
      if (action === "publish") {
        // Refused without a banner, or with a lot that has no photo.
        if (await publishAuctions([id], admin.id)) { result.skipped++; continue; }
      } else if (action === "unpublish") await unpublishAuction(id, admin.id);
      else await removeAuctions([id], admin.id);
      changed.push(id);
      result.done++;
    } catch (error) {
      console.error("Admin auction change failed:", (error as { code?: string }).code);
      result.skipped++;
    }
  }
  if (changed.length) {
    after(() => mailJob(async () => {
      if (action === "publish") await queueNew(changed);
      if (action === "cancel") await queueCancelled(changed);
      await planReminders();
    }));
  }
  return result;
}
