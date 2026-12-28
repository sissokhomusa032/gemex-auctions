"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { formatTzs, toCents } from "@/lib/money";
import type { AuctionBroadcast } from "@/lib/broadcast";
import type { Bidding } from "@/lib/bids";
import type { DeliveryMode } from "@/lib/broadcast";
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
export type Stage = {
  sessionId: number; status: LiveStatus; lot: StageLot | null; bidding: Bidding | null; room: RoomData;
  version: number; deliveryMode: DeliveryMode;
  competitor: { name: string; amount: string; userId: number | null } | null;
};

// Applies a newer committed bid from the real-time channel on top of the last state read.
// A round's bids only rise, so an older packet never lowers the displayed figures.
function overlay(stage: Stage | null, bid: AuctionBroadcast | null): Stage | null {
  const bidding = stage?.bidding;
  if (!stage || !bidding || !bid || bid.type !== "bid" || bidding.state !== "open" || bidding.roundId !== bid.roundId) return stage;
  if (bid.version <= stage.version) return stage;
  const top = bidding.bids[0];
  if (top && top.amountStr && bid.highest && toCents(top.amountStr) >= toCents(bid.highest)) return stage;
  const highest = bid.highest;
  const next = bid.next;
  return {
    ...stage,
    version: bid.version,
    competitor: highest ? { name: bid.name ?? "", amount: highest, userId: bid.highestUserId } : stage.competitor,
    bidding: {
      ...bidding,
      bids: highest ? [{ name: bid.name ?? "", amount: Number(highest), amountStr: highest, at: bid.at ?? new Date().toISOString(), mine: bid.highestUserId === currentUserId }, ...bidding.bids].slice(0, 10) : bidding.bids,
      count: Math.max(bidding.count, bid.count),
      next: Number(next),
      nextStr: next,
      highest: highest === null ? null : Number(highest),
      highestStr: highest,
      highestUserId: bid.highestUserId,
      version: bid.version,
      roundVersion: bid.roundVersion,
      canBid: (bidding.canBid || bidding.highestUserId === currentUserId) && bid.highestUserId !== currentUserId,
    },
  };
}

// Identity is supplied by ViewerRoom so `mine` reflects the actual signed-in user.
let currentUserId = 0;
export function setCurrentViewer(userId: number) { currentUserId = userId; }

// Both screens read the same authoritative server state regularly and also receive pushed updates.
// A versioned ETag avoids transferring or assembling state when nothing changed.
export function useStage(auctionId: number, lang: string, every = 3000) {
  const [stage, setStage] = useState<Stage | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [offline, setOffline] = useState(false);
  const [turn, setTurn] = useState({ n: 0, delay: 0 });
  const [pushed, setPushed] = useState<AuctionBroadcast | null>(null);
  const etag = useRef<string>("");
  const activeRef = useRef(true);

  const reread = useCallback((delay: number) => setTurn(({ n }) => ({ n: n + 1, delay })), []);
  useEffect(() => {
    activeRef.current = true;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const headers: Record<string, string> = {};
        if (etag.current) headers["If-None-Match"] = etag.current;
        const response = await fetch(`/api/live/${auctionId}/state?lang=${lang}`, { cache: "no-store", headers });
        const tag = response.headers.get("ETag");
        if (tag && active) etag.current = tag;
        if (active) {
          setOffline(response.status >= 500);
          setBlocked(response.status === 403);
          if (response.ok) {
            const next = await response.json() as Stage;
            setStage(next);
            setPushed((last) => (last && last.version > next.version ? last : null));
          } else if ([401, 403, 404].includes(response.status)) {
            setStage(null);
            setPushed(null);
          }
        }
      } catch {
        if (active) setOffline(true);
      }
      // Jitter keeps thousands of viewers from asking in the same instant.
      const hidden = typeof document !== "undefined" && document.visibilityState === "hidden";
      const interval = hidden ? Math.max(every, 10000) : every;
      if (active) timer = setTimeout(load, interval + Math.random() * 600);
    }
    timer = setTimeout(load, turn.delay);
    return () => { active = false; clearTimeout(timer); };
  }, [auctionId, lang, turn, every]);

  useEffect(() => {
    const wake = () => reread(0);
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    return () => {
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
    };
  }, [reread]);

  const signal = useCallback((payload: Uint8Array | string) => {
    const broadcast = parseAuctionBroadcast(payload);
    if (!broadcast) {
      reread(120 + Math.random() * 200);
      return;
    }
    if (broadcast.type === "bid") {
      setPushed((last) => (last && last.version >= broadcast.version ? last : broadcast));
    } else {
      // Lot, status, round or winner changed: resynchronize from the database immediately.
      etag.current = "";
      reread(Math.random() * 500);
    }
  }, [reread]);

  const refresh = useCallback(() => reread(0), [reread]);
  return { stage: overlay(stage, pushed), blocked, offline, refresh, signal };
}

export function parseAuctionBroadcast(payload: Uint8Array | string): AuctionBroadcast | null {
  try {
    const value = JSON.parse(typeof payload === "string" ? payload : new TextDecoder().decode(payload)) as Partial<AuctionBroadcast>;
    if (value.type === "bid" || value.type === "state") {
      if (typeof value.sessionId === "number" && typeof value.version === "number") return value as AuctionBroadcast;
    }
  } catch {}
  return null;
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

export const money = (lang: string, value: number | string | null) => formatTzs(value, lang);
export const clock = (lang: string, iso: string, seconds = false) =>
  new Intl.DateTimeFormat(lang, { timeStyle: seconds ? "medium" : "short", timeZone: "Africa/Dar_es_Salaam" }).format(new Date(iso));
export const lotLabel = (number: string) => `LOT ${number}`;

const paths = {
  play: "M8 5v14l11-7z", pause: "M7 5h3v14H7zM14 5h3v14h-3z", volume: "M4 9v6h4l5 4V5L8 9H4zM16 8a6 6 0 010 8",
  full: "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5", camera: "M3 7h12v10H3zM15 10l6-3v10l-6-3", mic: "M12 3a3 3 0 00-3 3v5a3 3 0 006 0V6a3 3 0 00-3-3zM6 11a6 6 0 0012 0M12 17v4",
  muted: "M4 9v6h4l5 4V5L8 9H4zM17 9l5 6M22 9l-5 6", shrink: "M9 4v5H4M20 9h-5M15 20h5v-5M4 15h5v5",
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
