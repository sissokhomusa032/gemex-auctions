"use client";

import { useEffect, useState } from "react";
import type { Bidding } from "@/lib/bids";
import type { LiveStatus } from "@/lib/live";
import type { Lot } from "@/lib/lots";
import type { Media } from "@/lib/media";
import type { RoomData } from "@/lib/room";

export type StageLot = Lot & { number: number; media: Media[] };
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

export const money = (lang: string, value: number) =>
  new Intl.NumberFormat(lang, { style: "currency", currency: "TZS", maximumFractionDigits: 0 }).format(value);
export const clock = (lang: string, iso: string, seconds = false) =>
  new Intl.DateTimeFormat(lang, { timeStyle: seconds ? "medium" : "short", timeZone: "Africa/Dar_es_Salaam" }).format(new Date(iso));
export const lotNumber = (n: number) => `LOT ${String(n).padStart(3, "0")}`;

const paths = {
  play: "M8 5v14l11-7z", pause: "M7 5h3v14H7zM14 5h3v14h-3z", volume: "M4 9v6h4l5 4V5L8 9H4zM16 8a6 6 0 010 8",
  full: "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5", camera: "M3 7h12v10H3zM15 10l6-3v10l-6-3", mic: "M12 3a3 3 0 00-3 3v5a3 3 0 006 0V6a3 3 0 00-3-3zM6 11a6 6 0 0012 0M12 17v4",
  screen: "M3 5h18v11H3zM8 20h8M12 16v4", stop: "M6 6h12v12H6z", live: "M12 10a2 2 0 100 4 2 2 0 000-4zM7 7a7 7 0 000 10M17 7a7 7 0 010 10",
  tune: "M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4", heart: "M12 20s-7-4.5-7-10a4 4 0 017-2.5A4 4 0 0119 10c0 5.5-7 10-7 10z",
};

export function Glyph({ name, className = "size-4" }: { name: keyof typeof paths; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name]} />
    </svg>
  );
}

export function Avatar({ name, small }: { name: string; small?: boolean }) {
  const letters = name.split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase();
  return <span aria-hidden="true" className={`grid shrink-0 place-content-center rounded-full bg-inverse text-xs font-bold text-on-inverse ${small ? "size-7" : "size-8"}`}>{letters}</span>;
}

export function Switch({ on, label, onChange }: { on: boolean; label: string; onChange: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={onChange}
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${on ? "bg-primary-strong" : "bg-border"}`}>
      <span className={`absolute left-0.5 top-0.5 size-5 rounded-full bg-background shadow transition-transform ${on ? "translate-x-5" : ""}`} />
    </button>
  );
}

// Phones show one area at a time under the bidding block. Desktop shows everything.
export function Tabs({ tabs, value, onChange, className = "" }: { tabs: [string, string][]; value: string; onChange: (key: string) => void; className?: string }) {
  return (
    <div className={`flex gap-4 border-b border-border lg:hidden ${className}`}>
      {tabs.map(([key, label]) => (
        <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)}
          className={`border-b-2 py-2 text-sm font-bold ${value === key ? "border-primary-strong text-primary-strong" : "border-transparent text-muted"}`}>{label}</button>
      ))}
    </div>
  );
}

export function Modal({ children }: { children: React.ReactNode }) {
  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 grid place-items-center bg-stage/60 p-4">
      <div className="w-full max-w-md rounded-lg border border-border bg-background p-6 text-foreground shadow-xl">{children}</div>
    </div>
  );
}

export const button = "inline-flex min-h-10 items-center justify-center gap-1 rounded-lg px-3 py-2 text-sm font-bold disabled:opacity-40";
export const plain = `${button} border border-border bg-surface hover:border-primary`;
export const pill = "inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-bold";
