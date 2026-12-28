import fs from "node:fs";
import path from "node:path";
import { RoomServiceClient } from "livekit-server-sdk";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
const env = Object.fromEntries(
  fs.readFileSync(path.join(root, ".env.local"), "utf8")
    .split(/\r?\n/)
    .filter((l) => l && !l.trim().startsWith("#") && l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, "")];
    })
);
if (!env.LIVEKIT_URL || /^(PASTE|REPLACE)/.test(env.LIVEKIT_API_KEY ?? "")) {
  console.log("LiveKit not configured");
  process.exit(0);
}
const rooms = new RoomServiceClient(env.LIVEKIT_URL.replace(/^ws/, "http"), env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET);
try {
  const list = await rooms.listRooms();
  console.log("ROOMS:", JSON.stringify(list.map((r) => ({ name: r.name, numParticipants: r.numParticipants, creationTime: r.creationTime })), (_, v) => typeof v === "bigint" ? Number(v) : v));
} catch (e) {
  console.log("LiveKit API error:", e.message?.slice(0, 300));
}
