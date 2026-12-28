-- 0035: Authoritative auction state and monotonic versioning for bidding and real-time sync.
-- Additive only; existing auction and bid data is preserved. All times are stored in UTC.

CREATE TABLE IF NOT EXISTS live_auction_state (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  session_id BIGINT UNSIGNED NOT NULL,
  auction_id BIGINT UNSIGNED NOT NULL,
  organization_id BIGINT UNSIGNED NULL,
  state_version BIGINT UNSIGNED NOT NULL DEFAULT 0,
  round_id BIGINT UNSIGNED NULL,
  round_version BIGINT UNSIGNED NOT NULL DEFAULT 0,
  status VARCHAR(10) NOT NULL DEFAULT 'none',
  auction_status VARCHAR(12) NOT NULL DEFAULT 'ready',
  current_lot_source VARCHAR(8) NULL,
  current_lot_id BIGINT UNSIGNED NULL,
  highest_bid_id BIGINT UNSIGNED NULL,
  highest_amount DECIMAL(15,2) NULL,
  highest_user_id BIGINT UNSIGNED NULL,
  bid_count INT UNSIGNED NOT NULL DEFAULT 0,
  next_amount DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  winner_user_id BIGINT UNSIGNED NULL,
  delivery_mode VARCHAR(12) NOT NULL DEFAULT 'livekit',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by BIGINT UNSIGNED NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  updated_by BIGINT UNSIGNED NULL,
  deleted_at DATETIME NULL,
  deleted_by BIGINT UNSIGNED NULL,
  UNIQUE KEY live_auction_state_session (session_id),
  KEY live_auction_state_auction (auction_id, state_version)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

ALTER TABLE live_lot_rounds
  ADD COLUMN IF NOT EXISTS version BIGINT UNSIGNED NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS highest_bid_id BIGINT UNSIGNED NULL,
  ADD COLUMN IF NOT EXISTS highest_amount DECIMAL(15,2) NULL,
  ADD COLUMN IF NOT EXISTS highest_user_id BIGINT UNSIGNED NULL,
  ADD COLUMN IF NOT EXISTS bid_count INT UNSIGNED NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS next_amount DECIMAL(15,2) NULL;

ALTER TABLE live_sessions
  ADD COLUMN IF NOT EXISTS state_version BIGINT UNSIGNED NOT NULL DEFAULT 0;
