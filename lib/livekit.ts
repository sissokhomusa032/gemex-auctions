import "server-only";

// Server only: the API secret must never reach the browser. Returns null until all three settings are real.
export function livekitConfig() {
  const { LIVEKIT_URL: url, LIVEKIT_API_KEY: apiKey, LIVEKIT_API_SECRET: apiSecret } = process.env;
  const ready = (value?: string): value is string => !!value && !/^(PASTE|REPLACE)/.test(value);
  return ready(url) && ready(apiKey) && ready(apiSecret) ? { url, apiKey, apiSecret } : null;
}
