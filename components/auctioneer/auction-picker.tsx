"use client";

import { useRouter } from "next/navigation";

// Shows one auction at a time. Choosing another opens its analytics.
export function AuctionPicker({ base, label, value, options }: { base: string; label: string; value: number; options: { id: number; label: string }[] }) {
  const router = useRouter();
  return (
    <label className="grid max-w-md gap-1 text-sm font-semibold">
      {label}
      <select value={value} onChange={(e) => router.push(`${base}?auction=${e.target.value}`)}
        className="w-full rounded-lg border border-border bg-background px-3 py-2.5 text-base">
        {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
      </select>
    </label>
  );
}
