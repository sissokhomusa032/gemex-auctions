"use client";

import { useEffect, useState } from "react";
import type { Dictionary } from "@/lib/i18n";
import type { Lot } from "@/lib/lots";
import type { Media } from "@/lib/media";
import type { LiveStatus } from "@/lib/live";

type Stage = { status: LiveStatus; lot: (Lot & { number: number; media: Media[] }) | null };
type Props = { auctionId: number; lang: string; t: Dictionary["studio"]; labels: Dictionary["lots"] };

// Follows the lot the auctioneer is presenting.
export function PresentedLot({ auctionId, lang, t, labels }: Props) {
  const [stage, setStage] = useState<Stage | null>(null);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    // The next request starts only after this one ends, so old answers never overwrite new ones.
    async function load() {
      try {
        const response = await fetch(`/api/live/${auctionId}/state?lang=${lang}`, { cache: "no-store" });
        const next: Stage | null = response.ok ? await response.json() : null;
        if (active && (response.ok || response.status === 404)) setStage(next);
      } catch {}
      if (active) timer = setTimeout(load, 4000);
    }
    void load();
    return () => { active = false; clearTimeout(timer); };
  }, [auctionId, lang]);

  if (!stage || stage.status === "completed" || stage.status === "cancelled") return null;
  const { lot } = stage;
  const money = new Intl.NumberFormat(lang, { style: "currency", currency: "TZS", maximumFractionDigits: 0 });

  return (
    <section aria-live="polite" className="mt-4 space-y-3 border-t border-border pt-4">
      {stage.status === "paused" && <p role="status" className="font-semibold text-danger">{t.paused}</p>}
      {lot && (
        <>
          <p className="text-sm font-bold text-primary-strong">{t.presenting} · LOT {String(lot.number).padStart(3, "0")} · {lot.category}</p>
          <h2 className="break-words font-display text-2xl">{lot.name}</h2>
          <div className="flex gap-3 overflow-x-auto">
            {lot.media.map((item) => item.mime.startsWith("video/")
              ? <video key={item.id} src={`/api/media/${item.id}`} controls preload="metadata" className="h-56 rounded-xl" />
              // eslint-disable-next-line @next/next/no-img-element
              : <img key={item.id} src={`/api/media/${item.id}`} alt={lot.name} className="h-56 rounded-xl object-cover" />)}
          </div>
          <p className="whitespace-pre-line break-words">{lot.description}</p>
          {lot.specifications && <p className="whitespace-pre-line break-words text-sm text-muted">{lot.specifications}</p>}
          <p className="font-semibold tabular-nums">{labels.startingPrice}: {money.format(lot.startingPrice)}</p>
          <p className="tabular-nums text-muted">{labels.bidIncrement}: {money.format(lot.bidIncrement)}</p>
        </>
      )}
    </section>
  );
}
