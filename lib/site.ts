const LIVE_SITE = "https://auctions.samora.co.tz";

// The public address used in shared links and SEO tags. A missing or local APP_URL falls back to the live domain.
export const siteUrl = () => {
  const url = (process.env.APP_URL ?? "").trim().replace(/\/+$/, "");
  return /^https:\/\/(?!localhost|127\.)/.test(url) ? url : LIVE_SITE;
};
