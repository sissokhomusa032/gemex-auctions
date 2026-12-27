"use server";

import { viewerToken } from "@/lib/live";
import { getUser } from "@/lib/session";

export async function joinLive(auctionId: number) {
  try {
    const user = await getUser();
    if (!user || !Number.isSafeInteger(auctionId) || auctionId <= 0) return { error: "failed" as const };
    return await viewerToken(auctionId, user);
  } catch (error) {
    console.error("Joining live failed:", (error as { code?: string }).code);
    return { error: "failed" as const };
  }
}
