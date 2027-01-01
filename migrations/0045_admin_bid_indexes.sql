-- 0045: Indexes for the admin bid ledger, which sorts and filters by time across all auctions.
-- Additive only; no row is changed.
ALTER TABLE live_bids ADD INDEX IF NOT EXISTS live_bids_created (created_at, id);
ALTER TABLE live_bid_requests ADD INDEX IF NOT EXISTS live_bid_requests_outcome_time (outcome, created_at, id);
