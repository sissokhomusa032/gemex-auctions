// Browser only: sends one file to /api/uploads in small pieces.
const PIECE = 4 * 1024 * 1024;

export const IMAGE_TYPES = "image/jpeg,image/png,image/webp";
export const MEDIA_TYPES = `${IMAGE_TYPES},video/mp4,video/webm`;

export const fitsLimit = (file: File) => file.size <= (file.type.startsWith("video/") ? 200 : 10) * 1024 * 1024;

export async function uploadFile(file: File, auctionId: number, lotId: number | null, onProgress: (percent: number) => void) {
  const id = crypto.randomUUID?.() ?? URL.createObjectURL(file).slice(-36);
  try {
    for (let offset = 0; offset < file.size; offset += PIECE) {
      onProgress(Math.round((offset / file.size) * 100));
      const query = new URLSearchParams({ upload: id, auction: String(auctionId), lot: lotId ? String(lotId) : "", offset: String(offset), total: String(file.size) });
      const response = await fetch(`/api/uploads?${query}`, { method: "POST", body: file.slice(offset, offset + PIECE) });
      if (!response.ok) return false;
    }
    return file.size > 0;
  } catch {
    return false;
  }
}
