"use client";

import { useState } from "react";
import { present } from "@/app/[lang]/auctioneer/live/actions";
import type { Dictionary } from "@/lib/i18n";

type Props = { sessionId: number; lots: { id: number; name: string }[]; initial: number | null; t: Dictionary["studio"] };

export function LotPresenter({ sessionId, lots, initial, t }: Props) {
  const [presented, setPresented] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function show(id: number) {
    setBusy(true);
    setFailed(false);
    const done = await present(sessionId, id).catch(() => false);
    if (done) setPresented(id);
    else setFailed(true);
    setBusy(false);
  }

  return (
    <section className="rounded-xl border border-border bg-background p-4">
      <h2 className="font-display text-xl">{t.lotQueue} ({lots.length})</h2>
      {failed && <p role="alert" className="text-danger">{t.presentFailed}</p>}
      <ul className="mt-2 divide-y divide-border">
        {lots.map((lot, index) => (
          <li key={lot.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span className="min-w-0 break-words">LOT {String(index + 1).padStart(3, "0")} · {lot.name}</span>
            {presented === lot.id
              ? <span className="font-semibold text-success">{t.presenting}</span>
              : <button type="button" className="rounded-lg bg-inverse px-4 py-2 font-semibold text-on-inverse disabled:opacity-50" disabled={busy} onClick={() => show(lot.id)}>{t.presentLot}</button>}
          </li>
        ))}
      </ul>
    </section>
  );
}
