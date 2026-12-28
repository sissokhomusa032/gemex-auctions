"use client";

import { useState } from "react";
import { Glyph, lotNumber, money, pill, type StageLot } from "@/components/live/shared";
import type { Dictionary } from "@/lib/i18n";

type Props = { lot: StageLot; presenting: boolean; lang: string; t: Dictionary["studio"]; r: Dictionary["room"]; labels: Dictionary["lots"] };

export function LotView({ lot, presenting, lang, t, r, labels }: Props) {
  const [picked, setPicked] = useState<number | null>(null);
  const shown = lot.media.find((item) => item.id === picked) ?? lot.media[0];

  return (
    <div className="grid items-start gap-6 md:grid-cols-12">
      <div className="flex flex-col gap-2 md:col-span-5">
        {shown && (shown.mime.startsWith("video/")
          ? <video key={shown.id} src={`/api/media/${shown.id}`} controls preload="metadata" className="aspect-[4/3] w-full rounded-lg border border-border bg-stage object-contain" />
          // eslint-disable-next-line @next/next/no-img-element
          : <img src={`/api/media/${shown.id}`} alt={lot.name} className="aspect-[4/3] w-full rounded-lg border border-border object-cover" />)}
        {lot.media.length > 1 && (
          <div className="grid grid-cols-4 gap-1">
            {lot.media.map((item, index) => (
              <button key={item.id} type="button" aria-label={`${labels.view} ${index + 1}`} onClick={() => setPicked(item.id)}
                className={`grid h-12 place-content-center overflow-hidden rounded-lg border bg-surface text-muted ${shown?.id === item.id ? "border-2 border-primary-strong" : "border-border"}`}>
                {item.mime.startsWith("video/") ? <Glyph name="play" />
                  // eslint-disable-next-line @next/next/no-img-element
                  : <img src={`/api/media/${item.id}`} alt="" loading="lazy" className="h-12 w-full object-cover" />}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-3 md:col-span-7">
        <div className="flex flex-wrap items-center gap-1">
          <span className="rounded-lg bg-inverse px-2 py-1 text-xs font-bold tabular-nums text-on-inverse">{lotNumber(lot.number)}</span>
          <span className="text-sm font-bold text-primary-strong">{lot.category}</span>
          {presenting && <span className={`${pill} bg-tint`}>{t.presenting}</span>}
        </div>
        <h2 className="break-words font-display text-[26px] leading-8">{lot.name}</h2>
        <p className="whitespace-pre-line break-words">{lot.description}</p>
        {lot.specifications && (
          <div className="border-t border-border pt-3">
            <h3 className="mb-1 text-xs font-bold uppercase text-muted">{r.specifications}</h3>
            <p className="whitespace-pre-line break-words text-sm">{lot.specifications}</p>
          </div>
        )}
        <p className="text-sm tabular-nums text-muted">
          {labels.startingPrice}: <b className="text-foreground">{money(lang, lot.startingPrice)}</b> · {labels.bidIncrement}: <b className="text-foreground">{money(lang, lot.bidIncrement)}</b>
        </p>
      </div>
    </div>
  );
}
