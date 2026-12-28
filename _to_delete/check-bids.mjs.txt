import { connect } from "./db-env.mjs";

const db = await connect();
try {
  const [duplicates] = await db.query(
    "SELECT round_id, amount, COUNT(*) AS n FROM live_bids GROUP BY round_id, amount HAVING n > 1 LIMIT 10",
  );
  const [totals] = await db.query("SELECT COUNT(*) AS n FROM live_bids");
  console.log("total bids:", totals[0].n, "duplicate (round, amount) pairs:", duplicates.length, duplicates);
} finally {
  await db.end();
}
