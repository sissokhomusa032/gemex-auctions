"use client";

import { useEffect, useState } from "react";
import type { Bidding } from "@/lib/bids";
import type { LiveStatus } from "@/lib/live";
import type { Media } from "@/lib/media";
import type { RoomData } from "@/lib/room";

export type AuctionInfo = {
  title: string; location: string; description: string; date: string; category: string | null; bannerId: number | null; published: boolean;
};
// A saved auction lot, or an item typed in during the session (no name, category or photos).
export type StageLot = {
  source: "lot" | "manual"; id: number; number: string; name: string | null; category: string | null;
  description: string; specifications: string; startingPrice: number; bidIncrement: number; media: Media[];
};
export type Stage = { sessionId: number; status: LiveStatus; lot: StageLot | null; bidding: Bidding | null; room: RoomData };

// Both screens read the same server state every 2 seconds. refresh() reads it again at once.
export function useStage(auctionId: number, lang: string) {
  const [stage, setStage] = useState<Stage | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [offline, setOffline] = useState(false);
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    // The next request starts only after this one ends, so old answers never overwrite new ones.
    async function load() {
      try {
        const response = await fetch(`/api/live/${auctionId}/state?lang=${lang}`, { cache: "no-store" });
        const next: Stage | null = response.ok ? await response.json() : null;
        if (active) {
          setOffline(response.status >= 500);
          setBlocked(response.status === 403);
          if (response.ok || [401, 403, 404].includes(response.status)) setStage(next);
        }
      } catch {
        if (active) setOffline(true);
      }
      if (active) timer = setTimeout(load, 2000);
    }
    void load();
    return () => { active = false; clearTimeout(timer); };
  }, [auctionId, lang, turn]);
  return { stage, blocked, offline, refresh: () => setTurn((n) => n + 1) };
}

// Time on air since the first start, as 00:00:00. Pauses are left out, and the clock stands still during one.
export function useElapsed(from: string | null | undefined, pausedSeconds = 0, pausedAt: string | null = null) {
  const [now, setNow] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  if (!from || !now) return null;
  const until = pausedAt ? Date.parse(pausedAt) : now;
  const s = Math.max(0, Math.floor((until - Date.parse(from)) / 1000) - pausedSeconds);
  return [s / 3600, (s / 60) % 60, s % 60].map((n) => String(Math.floor(n)).padStart(2, "0")).join(":");
}

export const money = (lang: string, value: number) =>
  new Intl.NumberFormat(lang, { style: "currency", currency: "TZS", maximumFractionDigits: 0 }).format(value);
export const clock = (lang: string, iso: string, seconds = false) =>
  new Intl.DateTimeFormat(lang, { timeStyle: seconds ? "medium" : "short", timeZone: "Africa/Dar_es_Salaam" }).format(new Date(iso));
export const lotLabel = (number: string) => `LOT ${number}`;

const paths = {
  play: "M8 5v14l11-7z", pause: "M7 5h3v14H7zM14 5h3v14h-3z", volume: "M4 9v6h4l5 4V5L8 9H4zM16 8a6 6 0 010 8",
  full: "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5", camera: "M3 7h12v10H3zM15 10l6-3v10l-6-3", mic: "M12 3a3 3 0 00-3 3v5a3 3 0 006 0V6a3 3 0 00-3-3zM6 11a6 6 0 0012 0M12 17v4",
  muted: "M4 9v6h4l5 4V5L8 9H4zM17 9l5 6M22 9l-5 6", shrink: "M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5",
  screen: "M3 5h18v11H3zM8 20h8M12 16v4", stop: "M6 6h12v12H6z", live: "M12 10a2 2 0 100 4 2 2 0 000-4zM7 7a7 7 0 000 10M17 7a7 7 0 010 10",
};

export function Glyph({ name, className = "size-4" }: { name: keyof typeof paths; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name]} />
    </svg>
  );
}

export function Modal({ children }: { children: React.ReactNode }) {
  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 grid place-items-center bg-stage/60 p-4">
      <div className="w-full max-w-md rounded-lg border border-border bg-background p-6 text-foreground shadow-xl">{children}</div>
    </div>
  );
}

export const button = "inline-flex min-h-10 items-center justify-center gap-1 rounded-lg px-3 py-2 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-40";
export const plain = `${button} border border-border bg-background hover:border-primary`;
export const primary = `${button} bg-primary-strong text-on-primary`;
export const pill = "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold";
