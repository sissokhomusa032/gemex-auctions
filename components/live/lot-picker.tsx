"use client";

import { useState } from "react";
import { present, presentManualLot } from "@/app/[lang]/auctioneer/live/actions";
import { button, lotLabel, money, pill, primary, type Stage, type StageLot } from "@/components/live/shared";
import type { Dictionary } from "@/lib/i18n";

type Props = {
  sessionId: number; lang: string; lots: StageLot[]; stage: Stage | null; over: boolean; refresh: () => void;
  t: Dictionary["studio"]; r: Dictionary["room"]; labels: Dictionary["lots"];
};

const field = "w-full rounded-lg border border-border bg-background px-3 py-2 text-base tabular-nums";
const digits = (value: string) => Number(value.replace(/[,\s]/g, ""));

// The two ways to put an item in front of viewers: a saved lot, or one typed in now.
export function LotPicker({ sessionId, lang, lots, stage, over, refresh, t, r, labels }: Props) {
  const [mode, setMode] = useState<"saved" | "manual">(lots.length ? "saved" : "manual");
  const [picked, setPicked] = useState<number | null>(null);
  const [form, setForm] = useState({ number: "", startingPrice: "", bidIncrement: "" });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const current = stage?.lot;
  const bidding = stage?.bidding?.state === "open";
  const locked = busy || over || bidding || !stage;
  const selected = lots.find((lot) => lot.id === picked) ?? lots.find((lot) => current?.source === "lot" && lot.id === current.id) ?? lots[0];
  const onScreen = (source: "lot" | "manual", id: number) => current?.source === source && current.id === id;
  const result = (item: { outcome: string | null; open: boolean } | undefined, shown: boolean) =>
    item?.outcome === "sold" ? t.sold : item?.outcome === "unsold" ? t.unsold : shown ? (item?.open ? t.open : t.presenting) : r.upcoming;

  async function showSaved(id: number) {
    setBusy(true);
    setProblem(null);
    const done = await present(sessionId, id).catch(() => false);
    if (done) refresh();
    else setProblem(t.presentFailed);
    setBusy(false);
  }

  async function showManual(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setProblem(null);
    const error = await presentManualLot(sessionId, {
      number: form.number, startingPrice: digits(form.startingPrice), bidIncrement: digits(form.bidIncrement),
    }).catch(() => "failed" as const);
    if (error) setProblem({ invalid: r.invalidManual, used: r.numberUsed, busy: r.finishBidding, failed: t.presentFailed }[error]);
    else {
      setForm({ number: "", startingPrice: "", bidIncrement: "" });
      refresh();
    }
    setBusy(false);
  }

  const input = (key: keyof typeof form, label: string, numeric: boolean) => (
    <label className="block text-sm font-bold">
      {label}
      <input required value={form[key]} maxLength={numeric ? 17 : 20} inputMode={numeric ? "numeric" : "text"} autoComplete="off"
        onChange={(event) => setForm({ ...form, [key]: event.target.value })} className={`${field} mt-1 font-normal`} />
    </label>
  );

  return (
    <section className="rounded-lg border border-border bg-background">
      <div role="tablist" className="flex border-b border-border">
        {([["saved", `${r.savedLots} (${lots.length})`], ["manual", r.manualEntry]] as const).map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={mode === key} onClick={() => { setMode(key); setProblem(null); }}
            className={`flex-1 border-b-2 px-3 py-3 text-sm font-bold ${mode === key ? "border-primary-strong text-primary-strong" : "border-transparent text-muted"}`}>{label}</button>
        ))}
      </div>

      <div className="space-y-3 p-4">
        {bidding && <p className="rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning">{r.finishBidding}</p>}
        {problem && <p role="alert" className="text-sm text-danger">{problem}</p>}

        {mode === "manual" ? (
          <form onSubmit={showManual} className="space-y-3">
            <p className="text-sm text-muted">{r.manualNote}</p>
            <div className="grid gap-3 @xl:grid-cols-3">
              {input("number", r.lotNumber, false)}
              {input("startingPrice", labels.startingPrice, true)}
              {input("bidIncrement", labels.bidIncrement, true)}
            </div>
            <button className={`${primary} w-full @xl:w-auto`} disabled={locked}>{t.presentLot}</button>
            {!!stage?.room.manual.length && (
              <ul className="divide-y divide-border border-t border-border">
                {stage.room.manual.map((item) => (
                  <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <span><b>{lotLabel(item.number)}</b> <span className="tabular-nums text-muted">{money(lang, item.startingPrice)}</span></span>
                    <span className={`${pill} bg-surface`}>{result(item, onScreen("manual", item.id))}</span>
                  </li>
                ))}
              </ul>
            )}
          </form>
        ) : !selected ? (
          <p className="text-sm text-muted">{r.noSavedLots}</p>
        ) : (
          <>
            <ul className="max-h-64 divide-y divide-border overflow-y-auto border-y border-border">
              {lots.map((lot) => (
                <li key={lot.id}>
                  <button type="button" aria-pressed={lot.id === selected.id} onClick={() => setPicked(lot.id)}
                    className={`flex w-full items-center justify-between gap-2 px-2 py-2 text-left text-sm hover:bg-surface ${lot.id === selected.id ? "bg-tint" : ""}`}>
                    <span className="min-w-0 flex-1 truncate"><b className="mr-2 tabular-nums">{lot.number}</b>{lot.name}</span>
                    <span className={`${pill} ${onScreen("lot", lot.id) ? "bg-success-soft text-success" : "bg-surface text-muted"}`}>
                      {result(stage?.room.lots.find((item) => item.id === lot.id), onScreen("lot", lot.id))}
                    </span>
                  </button>
                </li>
              ))}
            </ul>

            <div className="flex flex-wrap items-start gap-3">
              {selected.media[0] && !selected.media[0].mime.startsWith("video/") && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/api/media/${selected.media[0].id}`} alt="" className="size-20 rounded-lg object-cover" />
              )}
              <div className="min-w-0 flex-1 basis-48">
                <p className="text-xs font-bold text-primary-strong">{lotLabel(selected.number)} · {selected.category}</p>
                <h3 className="break-words font-display text-xl">{selected.name}</h3>
                <p className="line-clamp-3 whitespace-pre-line break-words text-sm text-muted">{selected.description}</p>
              </div>
            </div>
            <dl className="grid grid-cols-2 gap-3 text-sm tabular-nums">
              <div><dt className="text-xs text-muted">{t.startPrice}</dt><dd className="font-bold">{money(lang, selected.startingPrice)}</dd></div>
              <div><dt className="text-xs text-muted">{t.increment}</dt><dd className="font-bold">{money(lang, selected.bidIncrement)}</dd></div>
            </dl>
            <button type="button" className={`${button} w-full bg-inverse text-on-inverse`} disabled={locked || onScreen("lot", selected.id)} onClick={() => showSaved(selected.id)}>
              {onScreen("lot", selected.id) ? t.presenting : t.presentLot}
            </button>
          </>
        )}
      </div>
    </section>
  );
}
