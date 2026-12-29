"use server";

import { after } from "next/server";
import { actOnLot, type BidAction, type BidInput, type BidResult, type ItemRef } from "@/lib/bids";
import { announce } from "@/lib/announce";
import { mailJob, queueWinners } from "@/lib/mail-queue";
import { checkRateLimit } from "@/lib/rate-limit";
import { getUser } from "@/lib/session";

// Identity comes from the sign-in cookie. Permissions, version and amount are checked again in actOnLot.
export async function bidAction(sessionId: number, item: ItemRef, action: BidAction, bid?: BidInput): Promise<BidResult> {
  const user = await getUser();
  const isId = (value: unknown) => Number.isSafeInteger(value) && (value as number) > 0;
  // The amount travels as text, so it is never rounded on the way.
  const valid = action !== "bid" || (!!bid && typeof bid.amount === "string" && /^\d{1,13}(\.\d{1,2})?$/.test(bid.amount)
    && isId(bid.roundId) && typeof bid.requestKey === "string" && /^[0-9a-f-]{32,36}$/.test(bid.requestKey)
    && (bid.version === undefined || (isId(bid.version) && bid.version < 2 ** 50)));
  if (!user || !isId(sessionId) || !item || !["lot", "manual"].includes(item.source) || !isId(item.id)
    || !["open", "close", "confirm", "unsold", "bid"].includes(action) || !valid) return { error: "denied" };
  if (!(await checkRateLimit("bid", String(user.id), action === "bid" ? 30 : 40, 10000, true))) {
    return { error: "slow" };
  }
  const result = await actOnLot(sessionId, { source: item.source, id: item.id }, user.id, action,
    bid && { amount: bid.amount, roundId: bid.roundId, requestKey: bid.requestKey, version: bid.version });
  // Only after the commit, and after the reply, so a slow broadcast never delays or changes a result.
  if (!result.error) after(() => announce(sessionId, result.broadcast));
  if (!result.error && action === "confirm") after(() => mailJob(queueWinners));
  return result;
}
