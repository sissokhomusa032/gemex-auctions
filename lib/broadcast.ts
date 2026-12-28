// Shared real-time contract between the server, LiveKit data packets, SSE and the browser.
// Monetary figures travel as exact decimal strings so no JavaScript float rounding occurs.

export type BiddingState = "none" | "open" | "closed" | "sold" | "unsold";
export type DeliveryMode = "livekit" | "hls";

export type AuctionBroadcast = {
  type: "bid" | "state";
  sessionId: number;
  version: number;
  roundId: number | null;
  roundVersion: number;
  status: BiddingState;
  auctionStatus: string;
  currentLot: string | null;
  highest: string | null;
  next: string;
  highestUserId: number | null;
  name: string | null;
  at: string | null;
  count: number;
  winnerUserId: number | null;
  deliveryMode: DeliveryMode;
  serverTime: string;
};

export function parseBroadcast(raw: string): AuctionBroadcast | null {
  try {
    const value = JSON.parse(raw) as Partial<AuctionBroadcast>;
    if (value.type !== "bid" && value.type !== "state") return null;
    if (typeof value.sessionId !== "number" || typeof value.version !== "number") return null;
    return value as AuctionBroadcast;
  } catch {
    return null;
  }
}
