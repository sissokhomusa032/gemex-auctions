"use server";

import { command, type RoomCommand } from "@/lib/room";
import { getUser } from "@/lib/session";

const isId = (value: unknown) => Number.isSafeInteger(value) && (value as number) > 0;

export async function roomAction(sessionId: number, c: RoomCommand) {
  try {
    const user = await getUser();
    if (!user || !isId(sessionId) || !c || typeof c.type !== "string") return false;
    if (("commentId" in c && !isId(c.commentId)) || ("userId" in c && !isId(c.userId))) return false;
    if (!["comment", "like", "remove", "chatBlock", "sessionBlock", "comments", "pin", "leave"].includes(c.type)) return false;
    return await command(sessionId, user.id, c);
  } catch (error) {
    console.error("Room action failed:", (error as { code?: string }).code);
    return false;
  }
}
