import { del } from "@vercel/blob";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { adminLocked, getAuction, getAuctioneer } from "@/lib/auctions";
import { getLot } from "@/lib/lots";
import { isFileName, isRecorded, maxSize, mimeOf, saveUpload } from "@/lib/media";

// Gives the browser a short-lived token to upload to Blob, then records the finished file.
export async function POST(request: Request) {
  // Refuse requests sent from another website.
  const origin = request.headers.get("origin");
  if (!origin || URL.parse(origin)?.host !== request.headers.get("host")) return new Response(null, { status: 403 });
  const user = await getAuctioneer();
  if (!user) return new Response(null, { status: 403 });

  // No lot means this is the auction banner.
  const owns = async (auctionId: number, lotId: number | null) =>
    Number.isSafeInteger(auctionId) && auctionId > 0
    && Boolean(await getAuction(auctionId, user.id))
    // Administrators cannot change the files of a live or completed auction.
    && !(await adminLocked(auctionId, user.id))
    && (lotId === null || Boolean(await getLot(auctionId, lotId, "en")));

  try {
    const body = await request.json();

    if (body?.type === "save") {
      const { name, auctionId, lotId } = body as { name: string; auctionId: number; lotId: number | null };
      if (!isFileName(name) || !(await owns(auctionId, lotId))) return new Response(null, { status: 404 });
      const saved = await saveUpload(name, auctionId, lotId, user.id);
      // Only a rejected new file is deleted; a file already in use is never touched.
      if (saved === "invalid") await del(name).catch(() => {});
      return new Response(null, { status: saved === "done" ? 200 : 400 });
    }

    const result = await handleUpload({
      request,
      body: body as HandleUploadBody,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        const { auctionId, lotId } = JSON.parse(clientPayload ?? "{}") as { auctionId: number; lotId: number | null };
        const mime = mimeOf(pathname);
        if (!mime || (lotId === null && !mime.startsWith("image/")) || !(await owns(auctionId, lotId)) || await isRecorded(pathname)) {
          throw new Error("Upload refused");
        }
        return { allowedContentTypes: [mime], maximumSizeInBytes: maxSize(mime), addRandomSuffix: false };
      },
    });
    return Response.json(result);
  } catch (error) {
    console.error("Upload failed:", (error as Error).message);
    return new Response(null, { status: 400 });
  }
}
