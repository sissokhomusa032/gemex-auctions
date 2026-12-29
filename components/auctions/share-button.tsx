"use client";

import { useRef, useState } from "react";
import { Icon } from "@/components/ui/icons";

const text = {
  en: { share: "Share", copy: "Copy link", copied: "Link copied", email: "Email", more: "More", close: "Close" },
  sw: { share: "Shiriki", copy: "Nakili kiungo", copied: "Kiungo kimenakiliwa", email: "Barua pepe", more: "Zaidi", close: "Funga" },
  zh: { share: "分享", copy: "复制链接", copied: "链接已复制", email: "邮件", more: "更多", close: "关闭" },
};

// A share icon that opens a small dialog: WhatsApp, email, copy or the phone's share menu.
export function ShareButton({ lang, title, url, className = "" }: { lang: string; title: string; url: string; className?: string }) {
  const t = text[lang as keyof typeof text] ?? text.en;
  const dialog = useRef<HTMLDialogElement>(null);
  const [copied, setCopied] = useState(false);
  const message = encodeURIComponent(`${title} ${url}`);
  const option = "rounded-lg border border-border px-4 py-3 text-center text-sm font-semibold hover:bg-surface";

  const open = () => {
    setCopied(false);
    dialog.current?.showModal();
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  const more = async () => {
    if (!navigator.share) return copy();
    await navigator.share({ title, url }).catch(() => {});
  };

  return (
    <>
      <button type="button" onClick={open} aria-label={`${t.share}: ${title}`} title={t.share}
        className={`grid size-10 place-items-center rounded-full border border-border bg-background text-primary-strong shadow-md hover:bg-tint ${className}`}>
        <Icon name="share" />
      </button>
      <dialog ref={dialog} aria-label={t.share} onClick={(event) => event.target === dialog.current && dialog.current.close()}
        className="m-auto w-[min(22rem,calc(100%-2rem))] rounded-2xl bg-background p-0 text-foreground shadow-xl backdrop:bg-black/50">
        <div className="grid gap-3 p-5">
          <p className="break-words font-semibold">{title}</p>
          <input readOnly value={url} aria-label={t.copy} onFocus={(event) => event.target.select()}
            className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm" />
          <div className="grid grid-cols-2 gap-2">
            <a className={option} href={`https://wa.me/?text=${message}`} target="_blank" rel="noreferrer">WhatsApp</a>
            <a className={option} href={`mailto:?subject=${encodeURIComponent(title)}&body=${message}`}>{t.email}</a>
            <button type="button" className={option} onClick={copy}>{copied ? t.copied : t.copy}</button>
            <button type="button" className={option} onClick={more}>{t.more}</button>
          </div>
          <button type="button" className="nav-link justify-self-center" onClick={() => dialog.current?.close()}>{t.close}</button>
        </div>
      </dialog>
    </>
  );
}
