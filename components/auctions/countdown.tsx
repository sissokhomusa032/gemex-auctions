"use client";

import { useEffect, useState } from "react";
import type { Dictionary } from "@/lib/i18n";

export function Countdown({ start, end, t }: { start: number; end: number; t: Dictionary["public"] }) {
  // Starts empty, so the server and the browser render the same thing.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, []);

  if (now === null) return <p className="h-7" />;
  if (now >= end) return <p className="font-semibold text-muted">{t.ended}</p>;
  if (now >= start) return <p className="animate-pulse font-semibold text-success">● {t.live}</p>;

  const s = Math.floor((start - now) / 1000);
  const parts = [[Math.floor(s / 86400), t.days], [Math.floor(s / 3600) % 24, t.hours], [Math.floor(s / 60) % 60, t.minutes], [s % 60, t.seconds]] as const;
  return (
    <p className="flex flex-wrap gap-3 font-semibold tabular-nums text-primary-strong">
      {parts.map(([value, label]) => <span key={label}>{value} {label}</span>)}
    </p>
  );
}
