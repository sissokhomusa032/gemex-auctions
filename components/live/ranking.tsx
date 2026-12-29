"use client";

import { useEffect, useState } from "react";

const text = {
  en: { title: "Client ranking", name: "Client", top: "Highest bid (TZS)", bids: "Bids", empty: "No bids yet.", you: "you" },
  sw: { title: "Orodha ya wateja", name: "Mteja", top: "Dau la juu (TZS)", bids: "Madau", empty: "Bado hakuna dau.", you: "wewe" },
  zh: { title: "客户排名", name: "客户", top: "最高出价 (TZS)", bids: "出价次数", empty: "暂无出价。", you: "您" },
};

type Client = { name: string; amount: string; bids: number; mine: boolean };

// Highest bidder first. Reloads every 5 seconds while the page is visible.
export function Ranking({ auctionId, lang }: { auctionId: number; lang: string }) {
  const [clients, setClients] = useState<Client[] | null>(null);
  const t = text[lang as keyof typeof text] ?? text.en;

  useEffect(() => {
    let stopped = false;
    const load = async () => {
      if (document.hidden) return;
      try {
        const response = await fetch(`/api/ranking/${auctionId}`, { cache: "no-store" });
        if (!response.ok) return;
        const data = (await response.json()) as { clients: Client[] };
        if (!stopped) setClients(data.clients);
      } catch {
        // Keep the last list; the next run tries again.
      }
    };
    void load();
    const timer = setInterval(load, 5000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [auctionId]);

  if (!clients) return null;
  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold">{t.title}</h2>
      {clients.length === 0 ? <p className="mt-2 text-sm text-muted">{t.empty}</p> : (
        <div className="mt-3 max-h-96 overflow-auto rounded-lg border border-border bg-background">
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 bg-surface">
              <tr>
                <th className="px-3 py-2">#</th>
                <th className="px-3 py-2">{t.name}</th>
                <th className="px-3 py-2">{t.top}</th>
                <th className="px-3 py-2">{t.bids}</th>
              </tr>
            </thead>
            <tbody>
              {clients.map((c, i) => (
                <tr key={i} className={`border-t border-border ${c.mine ? "font-semibold" : ""}`}>
                  <td className="px-3 py-2">{i + 1}</td>
                  <td className="px-3 py-2">{c.name}{c.mine ? ` (${t.you})` : ""}</td>
                  <td className="whitespace-nowrap px-3 py-2">{Number(c.amount).toLocaleString("en-US")}</td>
                  <td className="px-3 py-2">{c.bids}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
