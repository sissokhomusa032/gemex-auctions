// Demo photos come from Wikimedia Commons (no API key) and are not uploaded to Blob.
// The file name holds the Commons page id, and the image is served by Wikimedia.
export const DEMO_PHOTO = "de300000-0000-4000-8000-";
export const AGENT = "GemExDemoSeeder/1.0 (https://actions.samora.co.tz)";

export type CommonsPage = {
  pageid: number;
  imageinfo?: { mime: string; width: number; thumburl?: string }[];
  videoinfo?: { derivatives?: { src: string; type: string; height?: number }[] }[];
};

export async function commons(params: Record<string, string>): Promise<CommonsPage[]> {
  const query = new URLSearchParams({ action: "query", format: "json", formatversion: "2", ...params });
  const response = await fetch(`https://commons.wikimedia.org/w/api.php?${query}`,
    { headers: { "User-Agent": AGENT }, cache: "no-store", signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(response.status === 429 ? "Wikimedia limit reached. Wait a few minutes." : `Wikimedia error ${response.status}`);
  const data = (await response.json()) as { query?: { pages?: CommonsPage[] } };
  return data.query?.pages ?? [];
}

const addresses = new Map<string, string>();

export async function demoPhotoUrl(name: string) {
  if (!name.startsWith(DEMO_PHOTO)) return null;
  let url = addresses.get(name);
  if (!url) {
    const id = Number(name.slice(DEMO_PHOTO.length, DEMO_PHOTO.length + 12));
    const [page] = await commons({ pageids: String(id), prop: "imageinfo", iiprop: "url", iiurlwidth: "500" });
    url = page?.imageinfo?.[0]?.thumburl;
    if (url) addresses.set(name, url);
  }
  return url ?? null;
}
