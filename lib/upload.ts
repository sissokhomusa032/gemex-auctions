// Browser only: sends one file straight to Vercel Blob, then asks the server to record it.
import { upload } from "@vercel/blob/client";

export const IMAGE_TYPES = "image/jpeg,image/png,image/webp";
export const MEDIA_TYPES = `${IMAGE_TYPES},video/mp4,video/webm`;

export const fitsLimit = (file: File) => file.size <= (file.type.startsWith("video/") ? 200 : 10) * 1024 * 1024;

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "video/mp4": "mp4", "video/webm": "webm",
};

export async function uploadFile(file: File, auctionId: number, lotId: number | null, onProgress: (percent: number) => void) {
  const extension = EXTENSIONS[file.type];
  if (!extension || !file.size) return false;
  try {
    const blob = await upload(`${crypto.randomUUID()}.${extension}`, file, {
      access: "public",
      handleUploadUrl: "/api/uploads",
      clientPayload: JSON.stringify({ auctionId, lotId }),
      contentType: file.type,
      multipart: file.size > 50 * 1024 * 1024,
      onUploadProgress: ({ percentage }) => onProgress(Math.round(percentage)),
    });
    const response = await fetch("/api/uploads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "save", name: blob.pathname, auctionId, lotId }),
    });
    return response.ok;
  } catch {
    return false;
  }
}
