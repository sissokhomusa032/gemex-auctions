import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // Ship the committed photos and videos with the media route on Vercel.
  outputFileTracingIncludes: {
    "/api/media/*": ["./storage/*.*", "./storage/banners/*"],
  },
  partialPrefetching: true,
  // Disable proxy buffering on the auction SSE channel and never cache per-viewer state.
  async headers() {
    return [
      {
        source: "/api/live/:auctionId/events",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-transform" },
          { key: "X-Accel-Buffering", value: "no" },
        ],
      },
      {
        source: "/api/admin-bids/events",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-transform" },
          { key: "X-Accel-Buffering", value: "no" },
        ],
      },
      {
        source: "/api/live/:auctionId/state",
        headers: [{ key: "Cache-Control", value: "private, no-store" }],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
