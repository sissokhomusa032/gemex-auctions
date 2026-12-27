"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteLot, setPublished, type ChangeResult } from "@/app/[lang]/auctioneer/actions";
import { Icon } from "@/components/ui/icons";
import type { Dictionary } from "@/lib/i18n";

export function PublishButton({ auctionId, published, t }: { auctionId: number; published: boolean; t: Dictionary["lots"] }) {
  const router = useRouter();
  const [result, setResult] = useState<ChangeResult | null>(null);
  const [busy, start] = useTransition();

  return (
    <div>
      <button type="button" className="btn" disabled={busy}
        onClick={() => start(async () => {
          setResult(await setPublished(auctionId, !published).catch(() => "failed" as const));
          router.refresh();
        })}>
        {published ? t.unpublish : t.publish}
      </button>
      {result === "partial" && <p role="alert" className="mt-2 text-sm text-danger">{t.publishBlocked}</p>}
      {result === "failed" && <p role="alert" className="mt-2 text-sm text-danger">{t.errors.server}</p>}
    </div>
  );
}

// Soft delete, after a second click to confirm.
export function RemoveLot({ auctionId, lotId, t }: { auctionId: number; lotId: number; t: Dictionary["lots"] }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [busy, start] = useTransition();

  return (
    <button type="button" disabled={busy} title={t.removeLot} aria-label={t.removeLot}
      className="rounded-md border border-border p-2 text-sm font-semibold text-danger hover:border-danger"
      onBlur={() => setAsking(false)}
      onClick={() => {
        if (!asking) return setAsking(true);
        start(async () => {
          await deleteLot(auctionId, lotId).catch(() => "failed");
          router.refresh();
        });
      }}>
      {asking ? t.confirmRemove : <Icon name="trash" className="size-4" />}
    </button>
  );
}
