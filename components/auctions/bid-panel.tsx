"use client";

import { useEffect, useRef, useState } from "react";
import { bidAction } from "@/app/[lang]/bid-actions";
import { Avatar, button, clock, lotNumber, Modal, money, pill, plain, Switch, type Stage } from "@/components/live/shared";
import type { BidAction } from "@/lib/bids";
import type { Dictionary } from "@/lib/i18n";

type Props = { stage: Stage; host: boolean; lang: string; t: Dictionary["studio"]; r: Dictionary["room"]; refresh: () => void; tabs?: React.ReactNode; showHistory?: boolean };

function beep() {
  const audio = new AudioContext();
  const tone = audio.createOscillator();
  const volume = audio.createGain();
  volume.gain.value = 0.08;
  tone.frequency.value = 880;
  tone.connect(volume).connect(audio.destination);
  tone.start();
  tone.stop(audio.currentTime + 0.15);
  tone.onended = () => void audio.close();
}

export function BidPanel({ stage, host, lang, t, r, refresh, tabs, showHistory = true }: Props) {
  // The first press asks, the second press does it. The amount is fixed when asked.
  const [asking, setAsking] = useState<{ action: BidAction; lotId: number; amount: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [sound, setSound] = useState(false);
  const heard = useRef<number | null>(null);
  const { lot, bidding } = stage;
  const highest = bidding?.bids[0]?.amount ?? 0;

  useEffect(() => {
    if (sound && heard.current !== null && highest > heard.current) beep();
    heard.current = highest;
  }, [highest, sound]);

  if (!lot || !bidding) return <section className="bg-surface p-4 text-muted sm:p-6">{r.noLot}{tabs}</section>;

  const top = bidding.bids[0];
  const { state } = bidding;
  const label = { open: t.openBid, close: t.closeBid, confirm: t.confirmWinner, unsold: t.markUnsold, bid: t.placeBid };
  const mine = bidding.bids.some((b) => b.mine);
  const status = state === "open" && !host && top ? (top.mine ? t.youLead : mine ? t.outbid : t.open)
    : { none: t.noRound, open: t.open, closed: t.awaiting, sold: t.sold, unsold: t.unsold }[state];
  const tone = status === t.outbid || state === "closed" ? "bg-warning-soft text-warning border-warning"
    : state === "open" || state === "sold" ? "bg-success-soft text-success border-success" : "bg-background text-muted border-border";
  const ask = (action: BidAction) => { setProblem(null); setAsking({ action, lotId: lot.id, amount: action === "bid" ? bidding.next : 0 }); };

  async function go() {
    if (!asking) return;
    setBusy(true);
    const error = await bidAction(stage.sessionId, asking.lotId, asking.action, asking.amount).catch(() => "failed" as const);
    setProblem(error && (error === "moved" ? t.moved : t.bidFailed));
    setAsking(null);
    setBusy(false);
    refresh();
  }

  const action = (kind: BidAction, enabled: boolean, style: string) => (
    <button type="button" disabled={!enabled || busy} onClick={() => ask(kind)} className={`inline-flex items-center justify-center rounded-lg px-2 py-2 text-xs font-bold disabled:opacity-40 max-lg:min-h-10 max-lg:disabled:hidden ${style}`}>{label[kind]}</button>
  );

  return (
    <section aria-live="polite" className="flex flex-col gap-3 border-b border-border bg-surface p-4 sm:p-6">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold uppercase text-muted">{r.floor} · {lotNumber(lot.number)}</span>
        {!host && <span className="flex items-center gap-2 text-xs text-muted">{r.bidSound}<Switch on={sound} label={r.bidSound} onChange={() => setSound(!sound)} /></span>}
      </div>
      {host ? (
        <>
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-display text-4xl tabular-nums">{top ? money(lang, top.amount) : "—"}</p>
              <p role="status" className={`${pill} border ${tone}`}>{status}</p>
            </div>
            <p className="text-sm tabular-nums text-muted">
              {top && <>{t.leading}: <b className="text-foreground">{top.name}</b> · </>}{t.nextMin}: <b className="text-primary-strong">{money(lang, bidding.next)}</b>
            </p>
          </div>
          <p className="flex flex-wrap justify-between gap-2 text-sm tabular-nums text-muted max-lg:hidden">
            <span>{t.startPrice}: {money(lang, lot.startingPrice)}</span>
            <span>{t.increment}: {money(lang, lot.bidIncrement)} · {t.bids}: {bidding.count}</span>
          </p>
        </>
      ) : (
        <>
      <p role="status" className={`rounded-lg border px-3 py-1 text-xs font-bold ${tone}`}>{status}</p>
      <div>
        <p className="text-xs font-bold text-muted">{t.highest}</p>
        <p className="font-display text-4xl leading-[44px] tabular-nums">{top ? money(lang, top.amount) : "—"}</p>
        <p className="text-xs text-muted">{top && <>{t.leading}: <b className="text-foreground">{top.name}</b> · </>}{t.bids}: {bidding.count}</p>
      </div>
      <dl className="grid grid-cols-2 gap-2 border-y border-border py-2 text-xs tabular-nums max-lg:hidden">
        <div><dt className="text-muted">{t.startPrice}</dt><dd className="font-bold">{money(lang, lot.startingPrice)}</dd></div>
        <div><dt className="text-muted">{t.increment}</dt><dd className="font-bold">{money(lang, lot.bidIncrement)}</dd></div>
      </dl>
        </>
      )}

      {host ? (
        <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
          {action("open", stage.status === "live" && (state === "none" || state === "unsold"), "bg-success text-on-primary")}
          {action("close", state === "open", "border border-border bg-background")}
          {action("confirm", state === "closed" && !!top, "bg-primary-strong text-on-primary")}
          {action("unsold", (state === "open" || state === "closed") && !top, "border border-border bg-background text-danger")}
        </div>
      ) : (
        <button type="button" disabled={!bidding.canBid || stage.status !== "live" || busy} onClick={() => ask("bid")}
          className="min-h-12 w-full rounded-lg bg-primary-strong px-4 py-3 font-bold text-on-primary hover:bg-inverse disabled:opacity-40">
          {t.placeBid} · {money(lang, bidding.next)}
        </button>
      )}
      {state === "sold" && top && <p className="rounded-lg border border-success bg-success-soft p-2 text-sm text-success">{r.winner}: <b>{top.name}</b> · {money(lang, top.amount)}</p>}
      {problem && <p role="alert" className="text-sm text-danger">{problem}</p>}

      {tabs}
      {bidding.bids.length > 0 && (
        <ol className={`max-h-72 divide-y divide-border overflow-y-auto rounded-lg border border-border bg-background px-3 ${showHistory ? "" : "max-md:hidden"}`}>
          {bidding.bids.map((bid, index) => (
            <li key={bid.amount} className="flex items-center gap-2 py-2 text-sm">
              <Avatar name={bid.name} small />
              <span className="min-w-0 flex-1">
                <span className="break-words">{bid.name}{bid.mine && ` (${r.you})`}</span>
                {index === 0 && <span className="text-success"> · {t.leading}</span>}
                <span className="block text-xs tabular-nums text-muted">{clock(lang, bid.at, true)}</span>
              </span>
              <b className="tabular-nums">{money(lang, bid.amount)}</b>
            </li>
          ))}
        </ol>
      )}

      {asking && (
        <Modal>
          <h2 className="font-display text-xl">{asking.action === "bid" ? r.confirmBid : label[asking.action]}</h2>
          <p className="mt-1 break-words text-muted">{lotNumber(lot.number)} — {lot.name}</p>
          {asking.action === "bid" && <p className="mt-3 font-display text-3xl tabular-nums text-primary-strong">{money(lang, asking.amount)}</p>}
          {asking.action === "confirm" && top && <p className="mt-3 font-bold">{top.name} · {money(lang, top.amount)}</p>}
          <div className="mt-6 flex justify-end gap-2 border-t border-border pt-3">
            <button type="button" className={plain} onClick={() => setAsking(null)}>{t.cancel}</button>
            <button type="button" className={`${button} bg-primary-strong text-on-primary`} disabled={busy} onClick={go}>{t.confirm}</button>
          </div>
        </Modal>
      )}
    </section>
  );
}
