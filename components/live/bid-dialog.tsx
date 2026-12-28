"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Modal, plain, primary } from "@/components/live/shared";
import { formatTzs, grouped, toCents } from "@/lib/money";
import type { BidResult } from "@/lib/bids";

const words = {
  en: {
    amount: "Your bid (TZS)", min: "Minimum next acceptable bid", highest: "Current highest bid",
    place: "Confirm Place Bid", cancel: "Cancel", confirmUpdated: "Confirm updated amount",
    raised: (name: string, high: string, min: string) =>
      `Another bidder${name ? ` (${name})` : ""} has submitted a higher bid of ${formatTzs(high)}. The minimum next acceptable bid is now ${formatTzs(min)}. Your amount was automatically updated to ${formatTzs(min)} — review it and confirm the updated amount below before placing your bid.`,
    kept: (name: string, high: string) =>
      `Another bidder${name ? ` (${name})` : ""} has submitted a higher bid of ${formatTzs(high)}. Your amount is still valid and has not been changed.`,
    low: "That amount is no longer available. Review the updated minimum and confirm before bidding.",
    stale: "The auction changed while you were bidding. Review the updated figures before bidding.",
    closed: "Bidding on this item is no longer open.",
    slow: "Too many attempts. Wait a few seconds.",
    failed: "We could not confirm your bid. Press Confirm Place Bid to try the same bid again.",
    denied: "Your bid was not accepted.",
    moved: "The auctioneer is now presenting a different item.",
  },
  sw: {
    amount: "Dau lako (TZS)", min: "Dau la chini linalokubalika", highest: "Dau la juu la sasa",
    place: "Thibitisha Weka Dau", cancel: "Ghairi", confirmUpdated: "Thibitisha kiasi kilichobadilishwa",
    raised: (name: string, high: string, min: string) =>
      `Mzabuni mwingine${name ? ` (${name})` : ""} amewasilisha dau kubwa zaidi la ${formatTzs(high)}. Dau la chini linalokubalika sasa ni ${formatTzs(min)}. Kiasi chako kimepandishwa kiotomatiki hadi ${formatTzs(min)} — kikague na uthibitishe kiasi kilichobadilishwa kabla ya kuweka dau.`,
    kept: (name: string, high: string) =>
      `Mzabuni mwingine${name ? ` (${name})` : ""} amewasilisha dau kubwa zaidi la ${formatTzs(high)}. Kiasi chako bado kinakubalika na hakijabadilishwa.`,
    low: "Kiasi hicho hakipatikani tena. Kagua kiwango kipya cha chini na uthibitishe kabla ya kudau.",
    stale: "Mnada ulibadilika wakati unadau. Kagua takwimu mpya kabla ya kudau.",
    closed: "Mnada wa bidhaa hii haujafunguliwa tena.",
    slow: "Majaribio ni mengi mno. Subiri sekunde chache.",
    failed: "Hatukuweza kuthibitisha dau lako. Bonyeza Thibitisha Weka Dau kujaribu tena dau hilo hilo.",
    denied: "Dau lako halikukubaliwa.",
    moved: "Msimamizi sasa anawasilisha bidhaa nyingine.",
  },
  zh: {
    amount: "您的出价（TZS）", min: "最低可接受出价", highest: "当前最高价",
    place: "确认出价", cancel: "取消", confirmUpdated: "确认更新后的金额",
    raised: (name: string, high: string, min: string) =>
      `另一位竞拍者${name ? `（${name}）` : ""}已提交更高的出价 ${formatTzs(high)}。当前最低可接受出价已更新为 ${formatTzs(min)}。您的出价已自动调整为 ${formatTzs(min)}，请核对并确认更新后的金额后再出价。`,
    kept: (name: string, high: string) =>
      `另一位竞拍者${name ? `（${name}）` : ""}已提交更高的出价 ${formatTzs(high)}。您的金额仍然有效，未作更改。`,
    low: "该金额已不再有效。请查看更新后的最低出价并确认后再出价。",
    stale: "拍卖状态在您出价时发生了变化，请核对最新信息后再出价。",
    closed: "此拍品的竞价已结束。",
    slow: "操作过于频繁，请稍候几秒。",
    failed: "无法确认您的出价。请再次点击确认出价重试同一金额。",
    denied: "您的出价未被接受。",
    moved: "拍卖师正在展示另一件拍品。",
  },
};

type Words = (typeof words)["en"];
type Notice = { kind: "raised" | "kept"; competitor: string; high: string; min: string };

// Works over plain HTTP too, where crypto.randomUUID is missing.
const newKey = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return [...bytes].map((n) => n.toString(16).padStart(2, "0")).join("");
};
// Whole TZS ceiling of an exact decimal string, using BigInt (never floating point).
const wholeCeiling = (value: string) => {
  const c = toCents(value);
  return ((c + 99n) / 100n).toString();
};

type Props = {
  lang: string; label: string; highest: string | null; next: string;
  version: number; roundId: number | null;
  competitor?: { name: string; amount: string } | null;
  open: boolean;
  submit: (amount: string, requestKey: string, version: number) => Promise<BidResult>;
  close: () => void;
};

export function BidDialog({ lang, label, highest, next, version, roundId, competitor, open, submit, close }: Props) {
  const w = (words[lang as keyof typeof words] ?? words.en) as Words;
  const [floor, setFloor] = useState(next);
  const [shownHigh, setShownHigh] = useState(highest);
  const [shownVersion, setShownVersion] = useState(version);
  const [amount, setAmount] = useState(() => wholeCeiling(next));
  const [requestKey, setRequestKey] = useState(newKey);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [needsConfirm, setNeedsConfirm] = useState(false);
  const [holdUntil, setHoldUntil] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<BidResult["error"]>(null);
  const sending = useRef(false);
  const busyRef = useRef(false);
  const pending = useRef<{ highest: string | null; next: string; version: number; competitor?: { name: string; amount: string } | null } | null>(null);
  const highRef = useRef(shownHigh);
  // The newest version already applied. Older figures (a slow poll after a refusal) are ignored.
  const versionRef = useRef(version);
  const competitorRef = useRef(competitor ?? null);
  highRef.current = shownHigh;
  competitorRef.current = competitor ?? null;

  // React to a competing bid or a newer authoritative version while the bidder is typing.
  // Never mutate the amount of a bid that is already in flight; apply it after the response.
  const applyUpdate = useCallback((update: { highest: string | null; next: string; version: number; competitor?: { name: string; amount: string } | null }) => {
    if (update.version < versionRef.current) return;
    versionRef.current = update.version;
    const min = wholeCeiling(update.next);
    const latestHigh = update.highest;
    setFloor(update.next);
    setShownHigh(latestHigh);
    setShownVersion(update.version);
    const winner = update.competitor?.name ?? "";
    const newHigh = update.competitor?.amount ?? latestHigh;
    const current = /^\d{1,13}$/.test(amount) ? toCents(amount) : -1n;
    if (current < toCents(update.next)) {
      setAmount(min);
      setRequestKey(newKey());
      setNeedsConfirm(true);
      setHoldUntil(Date.now() + 600);
      setError(null);
      setNotice({ kind: "raised", competitor: winner, high: newHigh ?? update.next, min: update.next });
    } else if (latestHigh !== null && (highRef.current === null || toCents(latestHigh) > toCents(highRef.current))) {
      setNotice({ kind: "kept", competitor: winner, high: newHigh ?? latestHigh ?? update.next, min: update.next });
    }
  }, [amount]);

  useEffect(() => {
    const update = { highest, next, version, competitor };
    if (busyRef.current) {
      pending.current = update;
      return;
    }
    if (update.version >= versionRef.current && (update.version > shownVersion || update.highest !== shownHigh || update.next !== floor)) {
      applyUpdate(update);
    }
  }, [highest, next, version, competitor, shownVersion, shownHigh, floor, applyUpdate]);

  useEffect(() => {
    if (!holdUntil) return;
    const timer = setTimeout(() => setHoldUntil(0), Math.max(0, holdUntil - Date.now()));
    return () => clearTimeout(timer);
  }, [holdUntil]);

  function edit(input: HTMLInputElement) {
    const before = input.value.slice(0, input.selectionStart ?? 0).replace(/\D/g, "").length;
    const digits = input.value.replace(/\D/g, "").replace(/^0+/, "").slice(0, 13);
    setAmount(digits);
    setRequestKey(newKey());
    setNeedsConfirm(false);
    setError(null);
    // Keep the cursor after the same digit once the commas move.
    requestAnimationFrame(() => {
      const text = grouped(digits);
      let position = 0;
      for (let found = 0; position < text.length && found < before; position++) if (/\d/.test(text[position])) found++;
      input.setSelectionRange(position, position);
    });
  }

  const valid = /^\d{1,13}$/.test(amount) && toCents(amount) >= toCents(floor);
  const ready = open && !busy && valid && !needsConfirm && Date.now() >= holdUntil;

  async function place(event: React.FormEvent) {
    event.preventDefault();
    if (!ready || sending.current) return;
    sending.current = true;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    const result = await submit(amount, requestKey, shownVersion).catch((): BidResult => ({ error: "failed" }));
    sending.current = false;
    busyRef.current = false;
    setBusy(false);
    if (!result.error) {
      close();
      return;
    }
    // The server stores each refusal against its request key, so a new attempt needs a new key.
    // Only an unconfirmed result ("failed") repeats the same key, so it can never bid twice.
    if (result.error !== "failed") setRequestKey(newKey());
    // A refusal can report newer authoritative figures before the next refresh arrives.
    if (result.error !== "moved") {
      const update = {
        highest: result.highestStr ?? result.highest?.toFixed(2) ?? highRef.current,
        next: result.nextStr ?? (result.next !== undefined ? result.next.toFixed(2) : floor),
        version: result.version ?? versionRef.current,
        competitor: competitorRef.current,
      };
      applyUpdate(update);
    }
    setError(result.error);
    if (pending.current) {
      const p = pending.current;
      pending.current = null;
      applyUpdate(p);
    }
  }

  const message = notice ? w[notice.kind](notice.competitor, notice.high, notice.min) : null;
  const errorText = error && error !== "moved" && error !== null
    ? (["low", "stale", "closed", "slow", "failed", "denied"].includes(error) ? w[error as "low" | "stale" | "closed" | "slow" | "failed" | "denied"] : w.denied)
    : null;

  return (
    <Modal>
      <form onSubmit={place}>
        <h2 className="font-display text-xl">{w.place}</h2>
        <p className="mt-1 break-words text-muted">{label}</p>
        <dl className="mt-3 grid grid-cols-2 gap-3 tabular-nums">
          <div><dt className="text-xs text-muted">{w.highest}</dt><dd className="break-words font-bold">{formatTzs(shownHigh, lang)}</dd></div>
          <div><dt className="text-xs text-muted">{w.min}</dt><dd className="break-words font-bold">{formatTzs(floor, lang)}</dd></div>
        </dl>
        <label className="mt-4 block text-sm font-bold">
          {w.amount}
          <input autoFocus inputMode="numeric" autoComplete="off" value={grouped(amount)} disabled={busy}
            aria-invalid={!valid} onChange={(event) => edit(event.target)}
            className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 font-display text-3xl tabular-nums" />
        </label>
        <p className="mt-1 text-xs text-muted">{w.min}: {formatTzs(floor, lang)}</p>
        <div aria-live="assertive" className="mt-2 space-y-1 text-sm">
          {message && open && <p className={`rounded-lg px-3 py-2 ${notice?.kind === "raised" ? "bg-warning-soft text-warning" : "bg-success-soft text-success"}`}>{message}</p>}
          {!open && !busy && <p className="text-danger">{w.closed}</p>}
          {errorText && <p className="text-danger">{errorText}</p>}
        </div>
        <div className="mt-6 flex flex-wrap justify-end gap-2 border-t border-border pt-3">
          <button type="button" className={plain} onClick={close}>{w.cancel}</button>
          {needsConfirm && !busy && (
            <button type="button" className={`${plain} border-warning text-warning`}
              onClick={() => { setNeedsConfirm(false); setHoldUntil(Date.now() + 600); }}>
              {w.confirmUpdated}
            </button>
          )}
          <button type="submit" className={primary} disabled={!ready}>{w.place}</button>
        </div>
      </form>
    </Modal>
  );
}
