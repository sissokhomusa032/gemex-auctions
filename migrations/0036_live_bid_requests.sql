-- 0036: Durable request-level idempotency and rejection audit trail for live bids.
-- One row per (user_id, request_key), including accepted and rejected bids.

CREATE TABLE IF NOT EXISTS live_bid_requests (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  session_id BIGINT UNSIGNED NOT NULL,
  auction_id BIGINT UNSIGNED NOT NULL,
  round_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  request_key VARCHAR(36) NOT NULL,
  amount DECIMAL(15,2) NOT NULL,
  outcome VARCHAR(10) NOT NULL,
  reason VARCHAR(20) NULL,
  highest_amount DECIMAL(15,2) NULL,
  next_amount DECIMAL(15,2) NULL,
  response_version BIGINT UNSIGNED NULL,
  organization_id BIGINT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by BIGINT UNSIGNED NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  updated_by BIGINT UNSIGNED NULL,
  deleted_at DATETIME NULL,
  deleted_by BIGINT UNSIGNED NULL,
  UNIQUE KEY live_bid_requests_key (user_id, request_key),
  KEY live_bid_requests_session (session_id, created_at, id),
  KEY live_bid_requests_round (round_id, created_at, id),
  KEY live_bid_requests_auction_user (auction_id, user_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
