import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getAuctioneer } from "@/lib/auctions";

// Sends a signed-in auctioneer from a public page to the dashboard.
export async function ToDashboard({ lang }: { lang: string }) {
  await connection();
  if (await getAuctioneer()) redirect(`/${lang}/auctioneer`);
  return null;
}
