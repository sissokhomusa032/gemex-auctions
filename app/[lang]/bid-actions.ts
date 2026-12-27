"use server";

import { actOnLot, type BidAction, type BidError } from "@/lib/bids";
import { getUser } from "@/lib/session";

// Identity comes from the sign-in cookie. Permissions and the amount are checked again in actOnLot.
export async function bidAction(sessionId: number, lotId: number, action: BidAction, amount = 0): Promise<BidError> {
  const user = await getUser();
  const isId = (value: number) => Number.isSafeInteger(value) && value > 0;
  if (!user || !isId(sessionId) || !isId(lotId) || !["open", "close", "confirm", "unsold", "bid"].includes(action) || !Number.isFinite(amount)) return "denied";
  return actOnLot(sessionId, lotId, user.id, action, amount);
}
