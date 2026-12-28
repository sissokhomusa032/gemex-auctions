-- 0037: Composite indexes for auction/session/lot/round/bidder/time/amount queries,
-- plus shared rate limiting and operational metrics tables.

ALTER TABLE live_bids
  ADD INDEX IF NOT EXISTS live_bids_round_time (round_id, created_at, id),
  ADD INDEX IF NOT EXISTS live_bids_round_user (round_id, user_id),
  ADD INDEX IF NOT EXISTS live_bids_round_amount_time (round_id, amount, created_at),
  ADD INDEX IF NOT EXISTS live_bids_user_time (user_id, created_at),
  ADD INDEX IF NOT EXISTS live_bids_auction_time (auction_id, created_at),
  ADD INDEX IF NOT EXISTS live_bids_lot_time (lot_id, created_at),
  ADD INDEX IF NOT EXISTS live_bids_manual_time (manual_lot_id, created_at);

ALTER TABLE live_lot_rounds
  ADD INDEX IF NOT EXISTS live_rounds_session_lot (session_id, lot_id, id),
  ADD INDEX IF NOT EXISTS live_rounds_session_status (session_id, status, id),
  ADD INDEX IF NOT EXISTS live_rounds_auction_opened (auction_id, opened_at),
  ADD INDEX IF NOT EXISTS live_rounds_manual (manual_lot_id, id);

ALTER TABLE live_events
  ADD INDEX IF NOT EXISTS live_events_session_time (session_id, created_at, id),
  ADD INDEX IF NOT EXISTS live_events_user_action_time (user_id, action, created_at),
  ADD INDEX IF NOT EXISTS live_events_action_time (action, created_at);

ALTER TABLE live_participants
  ADD INDEX IF NOT EXISTS live_participants_present (session_id, left_at, blocked_at),
  ADD INDEX IF NOT EXISTS live_participants_user_session (user_id, session_id);

ALTER TABLE live_sessions
  ADD INDEX IF NOT EXISTS live_sessions_auction_status (auction_id, status, id);

ALTER TABLE live_manual_lots
  ADD INDEX IF NOT EXISTS live_manual_lots_session_lot (session_id, id);

ALTER TABLE live_lot_results
  ADD INDEX IF NOT EXISTS live_lot_results_auction_time (auction_id, confirmed_at),
  ADD INDEX IF NOT EXISTS live_lot_results_winner (winner_user_id, confirmed_at);

CREATE TABLE IF NOT EXISTS live_rate_limits (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  scope VARCHAR(24) NOT NULL,
  subject_key VARCHAR(128) NOT NULL,
  window_start DATETIME NOT NULL,
  hits INT UNSIGNED NOT NULL DEFAULT 0,
  organization_id BIGINT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by BIGINT UNSIGNED NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  updated_by BIGINT UNSIGNED NULL,
  deleted_at DATETIME NULL,
  deleted_by BIGINT UNSIGNED NULL,
  UNIQUE KEY live_rate_limits_scope_subject (scope, subject_key, window_start),
  KEY live_rate_limits_window (window_start)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS live_metrics (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  session_id BIGINT UNSIGNED NULL,
  metric VARCHAR(40) NOT NULL,
  value DECIMAL(18,2) NOT NULL,
  details TEXT NULL,
  organization_id BIGINT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by BIGINT UNSIGNED NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  updated_by BIGINT UNSIGNED NULL,
  deleted_at DATETIME NULL,
  deleted_by BIGINT UNSIGNED NULL,
  KEY live_metrics_name_time (metric, created_at),
  KEY live_metrics_session_time (session_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
