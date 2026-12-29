import { getPool } from "@/lib/db";
import { toLang } from "@/lib/email-templates";
import { tokenId, validToken } from "@/lib/links";

// Records that an invitation link was opened, then shows the auction. The address bar holds no private data.
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const lang = toLang(new URL(request.url).searchParams.get("lang"));
  let path = `/${lang}`;
  if (validToken("invite", token)) {
    const id = tokenId(token)!;
    const [rows] = await getPool().execute<import("mysql2/promise").RowDataPacket[]>(
      "SELECT auction_id FROM auction_invitations WHERE id = ? AND deleted_at IS NULL", [id]);
    if (rows[0]) {
      await getPool().execute("UPDATE auction_invitations SET opened_at = COALESCE(opened_at, UTC_TIMESTAMP()) WHERE id = ?", [id]);
      path = `/${lang}/auctions/${Number(rows[0].auction_id)}`;
    }
  }
  return Response.redirect(new URL(path, request.url), 302);
}
