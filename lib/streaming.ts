import "server-only";
import type { DeliveryMode } from "./broadcast";

// LiveKit Cloud concurrent-connection limits (Build 100, Ship 1000, Scale 5000) make 20,000 direct
// WebRTC viewer seats impossible without an Enterprise contract. Large audiences therefore watch a
// CDN-backed HLS rendition while bidding and state are delivered over the lightweight auction channel.
export function streamingConfig() {
  const explicit = process.env.STREAM_DELIVERY_MODE === "hls" || process.env.STREAM_DELIVERY_MODE === "livekit"
    ? process.env.STREAM_DELIVERY_MODE as "hls" | "livekit" : "auto";
  const threshold = Number(process.env.LIVEKIT_MAX_DIRECT_VIEWERS) || 80;
  return {
    mode: explicit,
    hlsBase: process.env.STREAM_HLS_BASE?.replace(/\/$/, "") ?? "",
    hlsUrl: process.env.STREAM_HLS_URL?.trim() ?? "",
    threshold,
    // CDN cache TTL for the HLS manifest; segmented media is cached by the CDN itself.
    manifestCacheSeconds: Number(process.env.STREAM_MANIFEST_CACHE_SECONDS) || 3,
  };
}

export function hlsUrlFor(auctionId: number, roomName: string, config = streamingConfig()): string | null {
  if (config.hlsUrl) return config.hlsUrl;
  if (!config.hlsBase) return null;
  const safeRoom = encodeURIComponent(roomName);
  return `${config.hlsBase}/${auctionId}/${safeRoom}/index.m3u8`;
}

export function deliveryMode(directViewers: number, hasHls: boolean, config = streamingConfig()): DeliveryMode {
  if (config.mode === "hls") return "hls";
  if (config.mode === "livekit") return "livekit";
  return hasHls && directViewers >= config.threshold ? "hls" : "livekit";
}

export const streamingStatus = () => {
  const c = streamingConfig();
  return { mode: c.mode, threshold: c.threshold, hlsConfigured: Boolean(c.hlsUrl || c.hlsBase) };
};
