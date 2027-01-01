"use client";

import { useState } from "react";

export type Person = { id: number; name: string };
type Props = { people: Person[]; value: number; all: string; onChange: (id: number) => void };

// A dropdown with a search box.
export function AuctioneerPicker({ people, value, all, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const found = people.filter((p) => p.name.toLowerCase().includes(search.trim().toLowerCase()));
  const choose = (id: number) => { setOpen(false); onChange(id); };

  return (
    <div className="relative" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <button type="button" className="erp-input min-w-48 text-left" aria-expanded={open} onClick={() => { setSearch(""); setOpen(!open); }}>
        {people.find((p) => p.id === value)?.name ?? all}
      </button>
      {open && (
        <div className="absolute z-30 mt-1 w-64 rounded-lg border border-border bg-background p-2 shadow-xl">
          <input autoFocus type="search" aria-label="Search auctioneer" placeholder="Search auctioneer" value={search}
            className="erp-input w-full" onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} />
          <ul className="mt-2 max-h-56 overflow-y-auto">
            {[{ id: 0, name: all }, ...found].map((p) => (
              <li key={p.id}>
                <button type="button" className="w-full rounded-md px-3 py-2 text-left text-sm hover:bg-surface"
                  onMouseDown={(e) => e.preventDefault()} onClick={() => choose(p.id)}>{p.name}</button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
