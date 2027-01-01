"use client";

import { useState } from "react";
import { useBidSound } from "@/lib/bid-sound";
import { bidAction } from "@/app/[lang]/bid-actions";
import { BidDialog } from "@/components/live/bid-dialog";
import { button, clock, lotLabel, Modal, money, pill, plain, primary, type Stage } from "@/components/live/shared";
import type { BidAction } from "@/lib/bids";
import type { Dictionary } from "@/lib/i18n";

type Props = { stage: Stage; host: boolean; lang: string; t: Dictionary["studio"]; r: Dictionary["room"]; refresh: () => void };

// The item being sold, its bidding figures and the bidding buttons.
export function NowSelling({ stage, host, lang, t, r, refresh }: Props) {
  // The first press asks, the second press does it. The item is fixed when asked.
  const [asking, setAsking] = useState<{ action: BidAction; source: "lot" | "manual"; id: number; label: string } | null>(null);
  // A bid belongs to the round that was open when the dialog was opened.
  const [offer, setOffer] = useState<{ source: "lot" | "manual"; id: number; label: string; roundId: number; highest: string | null; next: string; increment: string; version: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { lot, bidding } = stage;
  useBidSound(bidding?.roundId, bidding?.count);

  if (!lot || !bidding) {
    return <section aria-live="polite" className="rounded-lg border border-dashed border-border p-6 text-center text-muted">{r.noLot}</section>;
  }

  const top = bidding.bids[0];
  const { state } = bidding;
  const names = { open: t.openBid, close: t.closeBid, confirm: t.confirmWinner, unsold: r.closeNoWinner, bid: t.placeBid };
  const mine = bidding.bids.some((b) => b.mine);
  const status = state === "open" && !host && top ? (top.mine ? t.youLead : mine ? t.outbid : t.open)
    : { none: t.noRound, open: t.open, closed: t.awaiting, sold: t.sold, unsold: t.unsold }[state];
  const tone = status === t.outbid || state === "closed" ? "bg-warning-soft text-warning"
    : state === "open" || state === "sold" ? "bg-success-soft text-success" : "bg-surface text-muted";
  const title = `${lotLabel(lot.number)}${lot.name ? ` — ${lot.name}` : ""}`;
  const ask = (action: BidAction) => {
    setProblem(null);
    setAsking({ action, source: lot.source, id: lot.id, label: title });
  };
  const offerBid = () => {
    setProblem(null);
    if (bidding.roundId === null) return;
    setOffer({ source: lot.source, id: lot.id, label: title, roundId: bidding.roundId, highest: top?.amountStr ?? null, next: bidding.nextStr, increment: String(lot.bidIncrement), version: stage.version });
  };
  const sameRound = !!offer && offer.roundId === bidding.roundId;

  async function go() {
    if (!asking) return;
    setBusy(true);
    const { error } = await bidAction(stage.sessionId, { source: asking.source, id: asking.id }, asking.action).catch(() => ({ error: "failed" as const }));
    setProblem(error && (error === "moved" ? t.moved : t.bidFailed));
    setAsking(null);
    setBusy(false);
    refresh();
  }

  const control = (action: BidAction, enabled: boolean, style: string) => (
    <button type="button" disabled={!enabled || busy} onClick={() => ask(action)} className={style}>{names[action]}</button>
  );

  return (
    <section aria-live="polite" className="overflow-hidden rounded-lg border border-border bg-background">
      <div className="flex flex-wrap items-start justify-between gap-3 bg-inverse p-4 text-on-inverse">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wider opacity-80">{t.presenting}</p>
          <p className="break-words font-display text-4xl tabular-nums">{lotLabel(lot.number)}</p>
          <p className="break-words text-sm">{lot.name ?? r.manualItem}{lot.category && ` · ${lot.category}`}</p>
        </div>
        <p role="status" className={`${pill} ${tone}`}>{status}</p>
      </div>

      <div className="space-y-3 p-4">
        <div>
          <p className="text-xs font-bold uppercase text-muted">{t.highest}</p>
          <p className="break-words font-display text-4xl tabular-nums text-primary-strong">{top ? money(lang, top.amount) : "—"}</p>
          <p className="break-words text-sm text-muted">{t.leading}: <b className="text-foreground">{top ? top.name : "—"}</b> · {t.bids}: <b className="tabular-nums text-foreground">{bidding.count}</b></p>
        </div>
        <dl className="grid grid-cols-2 gap-3 border-y border-border py-3 text-sm tabular-nums">
          <div><dt className="text-xs text-muted">{t.startPrice}</dt><dd className="font-bold">{money(lang, lot.startingPrice)}</dd></div>
          <div><dt className="text-xs text-muted">{t.increment}</dt><dd className="font-bold">{money(lang, lot.bidIncrement)}</dd></div>
        </dl>

        {host ? (
          <div className="grid grid-cols-2 gap-2">
            {control("open", stage.status === "live" && (state === "none" || state === "unsold"), `${button} bg-success text-on-primary`)}
            {control("close", state === "open", plain)}
            {control("confirm", state === "closed" && !!top, primary)}
            {control("unsold", (state === "open" || state === "closed") && !top, `${plain} text-danger`)}
          </div>
        ) : (
          <button type="button" disabled={!bidding.canBid || stage.status !== "live" || busy} onClick={offerBid} className={`${primary} min-h-12 w-full text-base`}>
            {t.placeBid} · {money(lang, bidding.next)}
          </button>
        )}
        {state === "sold" && top && <p className="rounded-lg bg-success-soft p-3 text-sm text-success">{r.winner}: <b>{top.name}</b> · {money(lang, top.amount)}</p>}
        {problem && <p role="alert" className="text-sm text-danger">{problem}</p>}
      </div>

      {asking && (
        <Modal>
          <h2 className="font-display text-xl">{names[asking.action]}</h2>
          <p className="mt-1 break-words text-muted">{asking.label}</p>
          {asking.action === "confirm" && top && <p className="mt-3 font-bold">{top.name} · {money(lang, top.amount)}</p>}
          <div className="mt-6 flex justify-end gap-2 border-t border-border pt-3">
            <button type="button" className={plain} onClick={() => setAsking(null)}>{t.cancel}</button>
            <button type="button" className={primary} disabled={busy} onClick={go}>{t.confirm}</button>
          </div>
        </Modal>
      )}

      {offer && (
        <BidDialog lang={lang} label={offer.label} close={() => setOffer(null)}
          highest={sameRound ? top?.amountStr ?? null : offer.highest} next={sameRound ? bidding.nextStr : offer.next}
          increment={offer.increment} version={sameRound ? stage.version : offer.version} roundId={offer.roundId}
          competitor={sameRound ? stage.competitor : null}
          open={sameRound && state === "open" && stage.status === "live"}
          submit={async (amount, requestKey, version) => {
            const result = await bidAction(stage.sessionId, { source: offer.source, id: offer.id }, "bid", { amount, roundId: offer.roundId, requestKey, version });
            refresh();
            return result;
          }} />
      )}
    </section>
  );
}

export function BidHistory({ stage, lang, r }: { stage: Stage; lang: string; r: Dictionary["room"] }) {
  const bids = stage.bidding?.bids ?? [];
  return (
    <section>
      <h2 className="mb-2 font-display text-xl">{r.bidHistory}</h2>
      {bids.length === 0 ? <p className="text-sm text-muted">{r.noBids}</p> : (
        <ol className="max-h-72 divide-y divide-border overflow-y-auto border-y border-border">
          {bids.map((bid, index) => (
            <li key={`${bid.amount}-${index}`} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span className="min-w-0">
                <span className="break-words">{bid.name}{bid.mine && ` (${r.you})`}</span>
                <span className="block text-xs tabular-nums text-muted">{clock(lang, bid.at, true)}</span>
              </span>
              <b className="tabular-nums">{money(lang, bid.amount)}</b>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
