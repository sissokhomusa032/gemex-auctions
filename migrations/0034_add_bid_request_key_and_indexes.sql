-- 0034: Repeat-safe bidding and the indexes used by the live room.
ALTER TABLE live_bids ADD COLUMN IF NOT EXISTS request_key VARCHAR(36) NULL;
ALTER TABLE live_bids ADD UNIQUE INDEX IF NOT EXISTS live_bids_request (user_id, request_key);
ALTER TABLE live_lot_rounds ADD INDEX IF NOT EXISTS live_rounds_auction (auction_id);
ALTER TABLE live_events ADD INDEX IF NOT EXISTS live_events_action (session_id, action, created_at);
ALTER TABLE live_events ADD INDEX IF NOT EXISTS live_events_user (user_id, created_at);
ALTER TABLE live_participants ADD INDEX IF NOT EXISTS live_participants_user (session_id, user_id);
