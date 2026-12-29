import { createHash, timingSafeEqual } from "node:crypto";
import { runEmailJobs } from "@/lib/mail-queue";

const digest = (value: string) => createHash("sha256").update(value).digest();

// Called by a scheduler with: Authorization: Bearer CRON_SECRET
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  const given = request.headers.get("authorization") ?? "";
  if (secret.length < 16 || !timingSafeEqual(digest(given), digest(`Bearer ${secret}`))) {
    return new Response(null, { status: 401 });
  }
  try {
    return Response.json(await runEmailJobs());
  } catch (error) {
    console.error("Reminders failed:", (error as { code?: string }).code);
    return new Response(null, { status: 500 });
  }
}

// Vercel's scheduler calls with GET and the same header.
export const GET = POST;
