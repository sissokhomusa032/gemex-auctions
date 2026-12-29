"use server";

import { after } from "next/server";
import { announce } from "@/lib/announce";
import { mailJob, queueLive } from "@/lib/mail-queue";
import { getAuctioneer } from "@/lib/auctions";
import { changeSession, openSession, type LiveAction } from "@/lib/live";
import { presentLot, presentManual, type ManualError, type ManualInput } from "@/lib/stage";

const isId = (value: number) => Number.isSafeInteger(value) && value > 0;
const log = (error: unknown) => console.error("Live session failed:", (error as { code?: string }).code);

export async function openLive(auctionId: number) {
  const user = await getAuctioneer();
  if (!user || !isId(auctionId)) return null;
  try {
    return await openSession(auctionId, user.id);
  } catch (error) {
    log(error);
    return null;
  }
}

export async function present(sessionId: number, lotId: number) {
  const user = await getAuctioneer();
  if (!user || !isId(sessionId) || !isId(lotId)) return false;
  try {
    return await presentLot(sessionId, lotId, user.id);
  } catch (error) {
    log(error);
    return false;
  }
}

export async function presentManualLot(sessionId: number, input: ManualInput): Promise<ManualError> {
  const user = await getAuctioneer();
  if (!user || !isId(sessionId)) return "failed";
  try {
    return await presentManual(sessionId, input, user.id);
  } catch (error) {
    log(error);
    return "failed";
  }
}

export async function controlLive(sessionId: number, action: LiveAction) {
  const user = await getAuctioneer();
  if (!user || !isId(sessionId) || !["start", "pause", "end"].includes(action)) return { error: "failed" as const };
  try {
    const result = await changeSession(sessionId, action, user);
    // Viewers learn of a start or pause at once. Ending removes the room, so the poll covers that.
    if (!("error" in result)) await announce(sessionId);
    // Sent only when the auctioneer really goes live. Resuming does not send it twice.
    if (!("error" in result) && action === "start") after(() => mailJob(() => queueLive(sessionId)));
    return result;
  } catch (error) {
    log(error);
    return { error: "failed" as const };
  }
}
