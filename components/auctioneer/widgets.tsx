export function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rise rounded-2xl border border-border bg-background p-5">
      <h2 className="mb-4 font-display text-lg">{title}</h2>
      {children}
    </section>
  );
}

export function Stat({ label, value, note }: { label: string; value: number | null; note?: string }) {
  return (
    <div className="rise rounded-2xl border border-border bg-background p-4" title={note}>
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 font-display text-3xl text-primary-strong">{value ?? "—"}</p>
    </div>
  );
}

export function Bars({ data, empty }: { data: { label: string; value: number }[]; empty: string }) {
  const max = Math.max(0, ...data.map((d) => d.value));
  if (!max) return <p className="text-muted">{empty}</p>;
  return (
    <ul className="grid gap-3">
      {data.map((d) => (
        <li key={d.label} className="grid grid-cols-[6rem_1fr_2rem] items-center gap-2 text-sm">
          <span>{d.label}</span>
          <span className="h-3 overflow-hidden rounded-full bg-surface">
            <span className="block h-full rounded-full bg-primary" style={{ width: `${(d.value / max) * 100}%` }} />
          </span>
          <span className="text-right font-semibold">{d.value}</span>
        </li>
      ))}
    </ul>
  );
}
