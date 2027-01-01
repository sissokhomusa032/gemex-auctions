import Link from "next/link";
import { LiveUpdates } from "@/components/admin/bid-management";
import { eastAfricaDate } from "@/components/admin/ui";
import type { BidDetail } from "@/lib/admin-bids";
import { formatTzs } from "@/lib/money";
import "@/components/auctioneer/auction-table.css";
import "@/components/admin/auction-list.css";
import "./bid-management.css";

const stamp = (iso: string | null) => {
  const d = new Date(iso ?? "");
  return Number.isNaN(d.getTime()) ? "—" : eastAfricaDate.format(d);
};
const reasonText = (reason: string | null) => ({
  low: "Below the minimum permitted bid",
  closed: "Bidding was not open",
  moved: "Bidding had moved to another lot or round",
  stale: "Bidding changed while the bid was being processed",
  denied: "Bidder was not permitted to bid",
  slow: "Too many bid attempts in a short time",
  failed: "Could not be recorded",
}[reason ?? ""] ?? reason ?? "No reason recorded");
const badge = (status: string) => (
  <span className={`erp-badge capitalize ${status === "accepted" ? "is-published" : "is-rejected"}`}>{status}</span>
);

function Facts({ title, rows }: { title: string; rows: [string, string][] }) {
  return (
    <section className="bid-box">
      <h3>{title}</h3>
      <dl className="bid-facts">
        {rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
    </section>
  );
}

export function BidDetailPage({ detail, reference, base, back, mark }: {
  detail: BidDetail | null; reference: string; base: string; back: string; mark: string;
}) {
  const backLink = <Link className="erp-btn justify-self-start" href={back ? `${base}?${back}` : base}>Back to all bids</Link>;
  if (!detail) {
    return <div className="erp-page">{backLink}<div className="erp-empty"><p>No bid found with reference {reference}.</p></div></div>;
  }
  const { bid, history } = detail;
  const lot = bid.lotNumber === "—" ? bid.lot : `Lot ${bid.lotNumber}: ${bid.lot}`;
  const result = bid.status === "rejected"
    ? `This bid was rejected. Reason: ${reasonText(bid.reason)}.`
    : bid.winner
      ? "This bid was accepted and is the confirmed winner of the lot."
      : "This bid was accepted. It is not a confirmed winner.";

  return (
    <div className="erp-page">
      <LiveUpdates mark={mark} />
      {backLink}

      <header className="bid-box">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-xl font-bold">{bid.bidder} bid {formatTzs(bid.amount)}</h2>
          {badge(bid.status)}
        </div>
        <p className="text-muted">{lot}, in {bid.auction}</p>
        <p className="font-semibold">{result}</p>
        <dl className="bid-amounts">
          <div><dt>Highest bid before this one</dt><dd>{formatTzs(bid.previous)}</dd></div>
          <div><dt>Minimum allowed</dt><dd>{formatTzs(bid.minimum)}</dd></div>
          <div className="is-this"><dt>This bid</dt><dd>{formatTzs(bid.amount)}</dd></div>
        </dl>
      </header>

      <div className="bid-columns">
        <Facts title="Who placed the bid" rows={[
          ["Name", bid.bidder], ["Email", bid.email || "—"], ["Phone", bid.phone || "—"],
        ]} />
        <Facts title="Where and when" rows={[
          ["Auction", bid.auction], ["Auctioneer", bid.auctioneer], ["Lot", lot],
          ["Time (EAT)", stamp(bid.at)],
          ["Round", `#${bid.roundId}, ${bid.roundStatus}${bid.outcome ? `, ${bid.outcome}` : ""}`],
          ["Bid reference", bid.ref],
        ]} />
      </div>

      <section className="grid gap-2">
        <div className="erp-section-title">
          <span>All bids in this round</span>
          <span className="text-xs font-normal text-muted">Newest first, up to 100. The bid above is highlighted.</span>
        </div>
        {!history.length ? <p className="text-sm text-muted">No entries recorded for this round.</p> : (
          <div className="erp-table-wrap live-scroll">
            <table className="erp-table">
              <thead><tr><th>Time (EAT)</th><th>Bidder</th><th>Amount</th><th>Result</th><th>Reference</th></tr></thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.ref} className={h.ref === bid.ref ? "bid-current" : undefined} aria-current={h.ref === bid.ref ? "true" : undefined}>
                    <td>{stamp(h.at)}</td>
                    <td>{h.bidder}</td>
                    <td className="erp-money">{formatTzs(h.amount)}</td>
                    <td>
                      {badge(h.status)}
                      {h.status === "rejected" && <div className="text-xs text-muted">{reasonText(h.reason)}</div>}
                    </td>
                    <td className="erp-bid-ref">
                      <Link className="erp-link" href={`${base}?${back ? `${back}&` : ""}detail=${h.ref}`}>{h.ref}</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <p className="erp-lock">This is a read-only record. Bids cannot be edited or deleted here.</p>
    </div>
  );
}
