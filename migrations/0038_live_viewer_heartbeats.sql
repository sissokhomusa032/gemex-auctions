-- 0038: Lightweight viewer attendance heartbeats and CDN stream session audit.
-- Keeps viewer presence accurate without a database write from every poll.

CREATE TABLE IF NOT EXISTS live_viewer_heartbeats (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  session_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  last_seen_at DATETIME NOT NULL,
  delivery_mode VARCHAR(12) NOT NULL DEFAULT 'livekit',
  organization_id BIGINT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by BIGINT UNSIGNED NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  updated_by BIGINT UNSIGNED NULL,
  deleted_at DATETIME NULL,
  deleted_by BIGINT UNSIGNED NULL,
  UNIQUE KEY live_viewer_heartbeats_session_user (session_id, user_id),
  KEY live_viewer_heartbeats_seen (session_id, last_seen_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS live_stream_sessions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  session_id BIGINT UNSIGNED NOT NULL,
  auction_id BIGINT UNSIGNED NOT NULL,
  delivery_mode VARCHAR(12) NOT NULL,
  hls_url VARCHAR(500) NULL,
  started_at DATETIME NOT NULL,
  ended_at DATETIME NULL,
  peak_viewers INT UNSIGNED NOT NULL DEFAULT 0,
  organization_id BIGINT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by BIGINT UNSIGNED NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  updated_by BIGINT UNSIGNED NULL,
  deleted_at DATETIME NULL,
  deleted_by BIGINT UNSIGNED NULL,
  KEY live_stream_sessions_session (session_id, started_at),
  KEY live_stream_sessions_auction (auction_id, started_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

ALTER TABLE live_visits
  ADD INDEX IF NOT EXISTS live_visits_session_left (session_id, left_at),
  ADD INDEX IF NOT EXISTS live_visits_session_user (session_id, user_id);
