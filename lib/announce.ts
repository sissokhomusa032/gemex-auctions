import "server-only";
import { DataPacket_Kind, RoomServiceClient } from "livekit-server-sdk";
import type { AuctionBroadcast } from "./broadcast";
import { publishAuction } from "./coordination";
import { getPool, getReadPool } from "./db";
import { broadcastFromState, syncAuctionState, type AuctionStateRow } from "./bids";
import { livekitConfig } from "./livekit";
import { metric } from "./metrics";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";

type Store = typeof globalThis & { gemexRooms?: RoomServiceClient };
const g = globalThis as Store;

function rooms(config: NonNullable<ReturnType<typeof livekitConfig>>) {
  const url = config.url.replace(/^ws/, "http");
  g.gemexRooms ??= new RoomServiceClient(url, config.apiKey, config.apiSecret);
  return g.gemexRooms;
}

// Broadcasts the authoritative state that was already committed, never browser-supplied figures.
export async function announce(sessionId: number, committed?: AuctionBroadcast | null) {
  try {
    let payload = committed ?? null;
    if (!payload) {
      const state: AuctionStateRow | null = await syncAuctionState(sessionId);
      if (!state) return;
      payload = broadcastFromState(state);
    }
    await publishAuction(payload);
    metric("broadcasts");
    const config = livekitConfig();
    if (!config) return;
    const [rows] = await getReadPool().execute<RowDataPacket[]>("SELECT room_name FROM live_sessions WHERE id = ?", [sessionId]);
    if (!rows[0]) return;
    await rooms(config).sendData(
      String(rows[0].room_name),
      new TextEncoder().encode(JSON.stringify(payload)),
      DataPacket_Kind.RELIABLE,
      { topic: "auction" },
    );
  } catch {
    // The room may not exist yet; reconnecting viewers still get authoritative state from the DB.
    metric("broadcast_errors");
  }
}

// Called after session status or delivery mode changes so all viewers receive a versioned update.
export async function bumpState(sessionId: number, by?: number) {
  await getPool().execute("UPDATE live_sessions SET state_version = state_version + 1, updated_by = ? WHERE id = ?", [by ?? null, sessionId]);
  const state = await syncAuctionState(sessionId);
  if (state) await announce(sessionId, broadcastFromState(state));
  return state;
}

export async function setDeliveryMode(sessionId: number, mode: "livekit" | "hls") {
  const [result] = await getPool().execute<ResultSetHeader>(
    "UPDATE live_auction_state SET delivery_mode = ?, state_version = state_version + 1 WHERE session_id = ? AND delivery_mode <> ?",
    [mode, sessionId, mode],
  );
  return result.affectedRows > 0;
}
