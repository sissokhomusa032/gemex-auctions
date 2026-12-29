"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { openLive } from "@/app/[lang]/auctioneer/live/actions";
import { Icon } from "@/components/ui/icons";

const text = {
  en: { go: "Go live", search: "Search auction...", empty: "Nothing found", none: "No auction is ready. Publish an auction first.", opening: "Opening...", failed: "Could not open the live room. Try again." },
  sw: { go: "Anza matangazo", search: "Tafuta mnada...", empty: "Hakuna kilichopatikana", none: "Hakuna mnada ulio tayari. Chapisha mnada kwanza.", opening: "Inafunguka...", failed: "Chumba cha mnada hakikufunguka. Jaribu tena." },
  zh: { go: "开始直播", search: "搜索拍卖...", empty: "未找到结果", none: "没有可直播的拍卖，请先发布一场。", opening: "正在打开...", failed: "无法打开直播间，请重试。" },
};

export type LiveOption = { id: number; title: string; date: string };

// A small card under the button: search, scroll, tap an auction and go to its live room.
export function GoLive({ lang, options }: { lang: string; options: LiveOption[] }) {
  const t = text[lang as keyof typeof text] ?? text.en;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState(0);
  const [failed, setFailed] = useState(false);
  const [busy, start] = useTransition();
  const root = useRef<HTMLDivElement>(null);

  const q = query.trim().toLowerCase();
  const found = q ? options.filter((o) => `${o.title} ${o.date}`.toLowerCase().includes(q)) : options;

  // A click outside or the Escape key closes the card.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const toggle = () => { setOpen(!open); setQuery(""); setFailed(false); };
  const go = (id: number) => {
    setPicked(id);
    setFailed(false);
    start(async () => {
      const session = await openLive(id).catch(() => null);
      if (session) router.push(`/${lang}/auctioneer/live/${session}`);
      else setFailed(true);
    });
  };

  return (
    <div className="erp-head">
      <div ref={root} className="relative">
        <button type="button" className="erp-btn is-primary" aria-expanded={open} onClick={toggle}>
          {t.go}<Icon name="down" className="size-4" />
        </button>

        {open && (
          <div className="absolute right-0 top-full z-30 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-lg border border-border bg-background p-2 shadow-xl">
            {!options.length ? <p className="p-2 text-sm text-muted">{t.none}</p> : (
              <>
                <div className="flex items-center gap-2 border-b border-border px-2">
                  <Icon name="search" className="size-4 shrink-0 text-muted" />
                  <input autoFocus type="text" value={query} placeholder={t.search} aria-label={t.search} onChange={(e) => setQuery(e.target.value)}
                    className="h-9 min-w-0 flex-1 bg-transparent text-sm" style={{ outline: "none", boxShadow: "none" }} />
                </div>
                <ul className="mt-1 max-h-64 overflow-y-auto">
                  {!found.length && <li className="p-2 text-sm text-muted">{t.empty}</li>}
                  {found.map((o) => (
                    <li key={o.id}>
                      <button type="button" disabled={busy} onClick={() => go(o.id)} className="w-full cursor-pointer rounded-md px-2 py-2 text-left hover:bg-surface disabled:opacity-60">
                        <span className="block break-words text-sm font-semibold">{o.title}</span>
                        <span className="block text-xs text-muted">{busy && picked === o.id ? t.opening : o.date}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {failed && <p role="alert" className="p-2 text-sm font-semibold text-danger">{t.failed}</p>}
          </div>
        )}
      </div>
    </div>
  );
}
