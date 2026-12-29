-- 0041: Email queue, delivery attempts, winner links, winner instructions and invitations.
CREATE TABLE IF NOT EXISTS email_queue (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  organization_id BIGINT UNSIGNED NULL,
  user_id BIGINT UNSIGNED NULL,
  recipient_email VARCHAR(190) NOT NULL,
  type VARCHAR(12) NOT NULL,
  auction_id BIGINT UNSIGNED NOT NULL,
  ref_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
  lang CHAR(2) NOT NULL DEFAULT 'en',
  dedupe_key VARCHAR(190) NOT NULL,
  event_at DATETIME NULL,
  scheduled_at DATETIME NOT NULL,
  next_attempt_at DATETIME NOT NULL,
  status VARCHAR(10) NOT NULL DEFAULT 'pending',
  attempts INT UNSIGNED NOT NULL DEFAULT 0,
  locked_at DATETIME NULL,
  sent_at DATETIME NULL,
  last_error VARCHAR(300) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by BIGINT UNSIGNED NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  updated_by BIGINT UNSIGNED NULL,
  deleted_at DATETIME NULL,
  deleted_by BIGINT UNSIGNED NULL,
  UNIQUE KEY email_queue_dedupe (dedupe_key),
  KEY email_queue_due (status, next_attempt_at),
  KEY email_queue_auction (auction_id, type),
  CONSTRAINT email_queue_auction_fk FOREIGN KEY (auction_id) REFERENCES auctions (id),
  CONSTRAINT email_queue_user_fk FOREIGN KEY (user_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS email_attempts (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  organization_id BIGINT UNSIGNED NULL,
  queue_id BIGINT UNSIGNED NOT NULL,
  outcome VARCHAR(10) NOT NULL,
  error VARCHAR(300) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by BIGINT UNSIGNED NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  updated_by BIGINT UNSIGNED NULL,
  deleted_at DATETIME NULL,
  deleted_by BIGINT UNSIGNED NULL,
  KEY email_attempts_queue (queue_id),
  CONSTRAINT email_attempts_queue_fk FOREIGN KEY (queue_id) REFERENCES email_queue (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS winner_links (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  organization_id BIGINT UNSIGNED NULL,
  result_id BIGINT UNSIGNED NOT NULL,
  nonce CHAR(32) NOT NULL,
  expires_at DATETIME NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by BIGINT UNSIGNED NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  updated_by BIGINT UNSIGNED NULL,
  deleted_at DATETIME NULL,
  deleted_by BIGINT UNSIGNED NULL,
  UNIQUE KEY winner_links_result (result_id),
  CONSTRAINT winner_links_result_fk FOREIGN KEY (result_id) REFERENCES live_lot_results (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS auction_email_details (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  organization_id BIGINT UNSIGNED NULL,
  auction_id BIGINT UNSIGNED NOT NULL,
  payment TEXT NULL,
  collection TEXT NULL,
  contact VARCHAR(300) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by BIGINT UNSIGNED NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  updated_by BIGINT UNSIGNED NULL,
  deleted_at DATETIME NULL,
  deleted_by BIGINT UNSIGNED NULL,
  UNIQUE KEY auction_email_details_auction (auction_id),
  CONSTRAINT auction_email_details_fk FOREIGN KEY (auction_id) REFERENCES auctions (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS auction_invitations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  organization_id BIGINT UNSIGNED NULL,
  auction_id BIGINT UNSIGNED NOT NULL,
  inviter_id BIGINT UNSIGNED NOT NULL,
  email VARCHAR(190) NOT NULL,
  opened_at DATETIME NULL,
  declined_at DATETIME NULL,
  registered_user_id BIGINT UNSIGNED NULL,
  registered_at DATETIME NULL,
  participated_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by BIGINT UNSIGNED NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  updated_by BIGINT UNSIGNED NULL,
  deleted_at DATETIME NULL,
  deleted_by BIGINT UNSIGNED NULL,
  UNIQUE KEY auction_invitations_once (auction_id, inviter_id, email),
  KEY auction_invitations_email (email),
  CONSTRAINT auction_invitations_auction_fk FOREIGN KEY (auction_id) REFERENCES auctions (id),
  CONSTRAINT auction_invitations_user_fk FOREIGN KEY (inviter_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
