"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { changeMedia, type MediaAction } from "@/app/[lang]/auctioneer/actions";
import type { Dictionary } from "@/lib/i18n";
import type { Media } from "@/lib/media";

// Saved files of a lot (order and main photo), or the older files of an auction (remove only).
export function MediaGrid({ items, sortable, t }: { items: Media[]; sortable: boolean; t: Dictionary["lots"] }) {
  const router = useRouter();
  const [asking, setAsking] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, start] = useTransition();
  const main = items.find((m) => m.primary && m.mime.startsWith("image/")) ?? items.find((m) => m.mime.startsWith("image/"));

  const run = (id: number, action: MediaAction) => {
    if (action === "remove" && asking !== id) return setAsking(id);
    setAsking(null);
    start(async () => {
      const result = await changeMedia(id, action).catch(() => "failed" as const);
      setFailed(result === "failed");
      router.refresh();
    });
  };
  const small = "rounded-md border border-border bg-background px-2 py-1 text-sm font-semibold disabled:opacity-40";

  return (
    <>
      {failed && <p role="alert" className="mt-3 text-danger">{t.errors.server}</p>}
      <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {items.map((item, index) => (
          <li key={item.id} className="overflow-hidden rounded-2xl border border-border bg-surface">
            {item.mime.startsWith("video/") ? (
              <video src={`/api/media/${item.id}`} controls preload="metadata" className="aspect-square w-full object-cover" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/api/media/${item.id}`} alt="" className="aspect-square w-full object-cover" />
            )}
            <div className="flex flex-wrap items-center justify-center gap-2 p-2">
              {sortable && (
                <>
                  <button type="button" className={small} disabled={busy || index === 0} aria-label={t.earlier} title={t.earlier} onClick={() => run(item.id, "earlier")}>←</button>
                  <button type="button" className={small} disabled={busy || index === items.length - 1} aria-label={t.later} title={t.later} onClick={() => run(item.id, "later")}>→</button>
                  {item.id === main?.id ? <span className="text-sm font-bold text-success">{t.main}</span> : item.mime.startsWith("image/") && (
                    <button type="button" className={small} disabled={busy} onClick={() => run(item.id, "primary")}>{t.makeMain}</button>
                  )}
                </>
              )}
              <button type="button" className={`${small} text-danger`} disabled={busy} onClick={() => run(item.id, "remove")}>
                {asking === item.id ? t.confirmRemove : t.remove}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
