-- 0039: Database-enforced uniqueness of each bid amount within a bidding round.
-- Two simultaneous bids for the exact same amount cannot both be committed, even if
-- every application instance fails to serialize them. Additive only; existing data preserved.

ALTER TABLE live_bids
  ADD UNIQUE INDEX IF NOT EXISTS live_bids_round_amount (round_id, amount);
