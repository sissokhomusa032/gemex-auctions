"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { openLive } from "@/app/[lang]/auctioneer/live/actions";

const text = {
  en: { label: "Choose the auction", pick: "Select an auction", go: "Go live", draft: "publish it first", closed: "already finished", none: "No auction is ready. Publish an auction first.", failed: "Could not open the live room. Try again." },
  sw: { label: "Chagua mnada", pick: "Chagua mnada", go: "Anza matangazo", draft: "uchapishe kwanza", closed: "umekwisha", none: "Hakuna mnada ulio tayari. Chapisha mnada kwanza.", failed: "Chumba cha mnada hakikufunguka. Jaribu tena." },
  zh: { label: "选择拍卖", pick: "请选择一场拍卖", go: "开始直播", draft: "请先发布", closed: "已结束", none: "没有可直播的拍卖，请先发布一场。", failed: "无法打开直播间，请重试。" },
};

export type LiveOption = { id: number; label: string; published: boolean; closed: boolean };

// Pick an auction, then open its live room. Drafts and finished auctions are listed with the reason.
export function GoLive({ lang, options }: { lang: string; options: LiveOption[] }) {
  const t = text[lang as keyof typeof text] ?? text.en;
  const router = useRouter();
  const [id, setId] = useState(0);
  const [failed, setFailed] = useState(false);
  const [busy, start] = useTransition();
  const ready = options.some((o) => o.published && !o.closed);

  const go = () => start(async () => {
    setFailed(false);
    const session = await openLive(id).catch(() => null);
    if (session) router.push(`/${lang}/auctioneer/live/${session}`);
    else setFailed(true);
  });

  return (
    <div className="grid gap-2 rounded-lg border border-border bg-background p-4">
      <label className="grid gap-1 text-sm font-semibold">
        {t.label}
        <span className="flex flex-wrap gap-2">
          <select value={id} onChange={(e) => { setId(Number(e.target.value)); setFailed(false); }} className="erp-input min-w-0 flex-1">
            <option value={0}>{t.pick}</option>
            {options.map((o) => (
              <option key={o.id} value={o.id} disabled={!o.published || o.closed}>
                {o.label}{o.closed ? ` (${t.closed})` : !o.published ? ` (${t.draft})` : ""}
              </option>
            ))}
          </select>
          <button type="button" className="erp-btn is-primary" disabled={!id || busy} onClick={go}>{t.go}</button>
        </span>
      </label>
      {!ready && <p className="text-sm text-muted">{t.none}</p>}
      {failed && <p role="alert" className="text-sm font-semibold text-danger">{t.failed}</p>}
    </div>
  );
}
