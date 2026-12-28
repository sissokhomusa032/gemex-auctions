"use server";

import { command, type RoomCommand } from "@/lib/room";
import { getUser } from "@/lib/session";

const isId = (value: unknown) => Number.isSafeInteger(value) && (value as number) > 0;

export async function roomAction(sessionId: number, c: RoomCommand) {
  try {
    const user = await getUser();
    if (!user || !isId(sessionId) || !c || !["sessionBlock", "leave"].includes(c.type)) return false;
    if (c.type === "sessionBlock" && !isId(c.userId)) return false;
    return await command(sessionId, user.id, c);
  } catch (error) {
    console.error("Room action failed:", (error as { code?: string }).code);
    return false;
  }
}
