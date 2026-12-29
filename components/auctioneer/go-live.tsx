"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { openLive } from "@/app/[lang]/auctioneer/live/actions";
import { Icon } from "@/components/ui/icons";

const text = {
  en: { go: "Go live", label: "Auction", pick: "Select an auction", search: "Search...", empty: "Nothing found", cancel: "Cancel", none: "No auction is ready. Publish an auction first.", failed: "Could not open the live room. Try again." },
  sw: { go: "Anza matangazo", label: "Mnada", pick: "Chagua mnada", search: "Tafuta...", empty: "Hakuna kilichopatikana", cancel: "Ghairi", none: "Hakuna mnada ulio tayari. Chapisha mnada kwanza.", failed: "Chumba cha mnada hakikufunguka. Jaribu tena." },
  zh: { go: "开始直播", label: "拍卖", pick: "请选择一场拍卖", search: "搜索...", empty: "未找到结果", cancel: "取消", none: "没有可直播的拍卖，请先发布一场。", failed: "无法打开直播间，请重试。" },
};

export type LiveOption = { id: number; label: string };

// A button that opens a small popup: search for an auction, choose it, open its live room.
export function GoLive({ lang, options }: { lang: string; options: LiveOption[] }) {
  const t = text[lang as keyof typeof text] ?? text.en;
  const router = useRouter();
  const [shown, setShown] = useState(false);
  const [list, setList] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [id, setId] = useState(0);
  const [failed, setFailed] = useState(false);
  const [busy, start] = useTransition();

  const selected = options.find((o) => o.id === id);
  const q = query.trim().toLowerCase();
  const found = q ? options.filter((o) => o.label.toLowerCase().includes(q)) : options;

  const close = () => { setShown(false); setList(false); setQuery(""); setId(0); setFailed(false); };
  const toggle = () => { setList(!list); setQuery(""); setActive(0); };
  const choose = (option: LiveOption) => { setId(option.id); setList(false); setQuery(""); setFailed(false); };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      // Close only the list, not the popup.
      e.preventDefault();
      setList(false);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive(Math.min(found.length - 1, active + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive(Math.max(0, active - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (found[active]) choose(found[active]);
    }
  };

  const go = () => start(async () => {
    setFailed(false);
    const session = await openLive(id).catch(() => null);
    if (session) router.push(`/${lang}/auctioneer/live/${session}`);
    else setFailed(true);
  });

  return (
    <div className="erp-head">
      <button type="button" className="erp-btn is-primary" onClick={() => setShown(true)}>{t.go}</button>

      {shown && (
        <dialog ref={(node) => { if (node && !node.open) node.showModal(); }} onClose={close}
          className="m-auto w-[min(27.5rem,calc(100%-2rem))] rounded-md border border-border bg-background p-5 text-foreground shadow-xl backdrop:bg-foreground/45">
          <h2 className="text-lg font-semibold">{t.go}</h2>

          {!options.length ? <p className="mt-3 text-sm text-muted">{t.none}</p> : (
            <div className="mt-4 grid gap-1">
              <span className="text-sm font-semibold">{t.label}</span>
              <button type="button" className="erp-input flex w-full items-center justify-between gap-2 text-left" aria-haspopup="listbox" aria-expanded={list} onClick={toggle}>
                <span className={`min-w-0 truncate ${selected ? "" : "text-muted"}`}>{selected ? selected.label : t.pick}</span>
                <Icon name="down" className="size-4 shrink-0" />
              </button>

              {list && (
                <div className="overflow-hidden rounded-md border border-border bg-background shadow-lg" onKeyDown={onKey}>
                  <div className="flex items-center gap-2 border-b border-border px-3">
                    <Icon name="search" className="size-4 shrink-0 text-muted" />
                    <input autoFocus type="text" value={query} placeholder={t.search} aria-label={t.search} className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none"
                      onChange={(e) => { setQuery(e.target.value); setActive(0); }} />
                  </div>
                  <ul role="listbox" className="max-h-60 overflow-y-auto py-1">
                    {!found.length && <li className="px-3 py-3 text-sm text-muted">{t.empty}</li>}
                    {found.map((o, i) => (
                      <li key={o.id} role="option" aria-selected={o.id === id} onMouseEnter={() => setActive(i)} onClick={() => choose(o)}
                        className={`flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-sm ${i === active ? "bg-surface" : ""} ${o.id === id ? "font-semibold text-primary-strong" : ""}`}>
                        <span className="min-w-0 break-words">{o.label}</span>
                        {o.id === id && <Icon name="check" className="size-4 shrink-0" />}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {failed && <p role="alert" className="mt-3 text-sm font-semibold text-danger">{t.failed}</p>}

          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className="erp-btn" onClick={close} disabled={busy}>{t.cancel}</button>
            <button type="button" className="erp-btn is-primary" disabled={!id || busy} onClick={go}>{t.go}</button>
          </div>
        </dialog>
      )}
    </div>
  );
}
