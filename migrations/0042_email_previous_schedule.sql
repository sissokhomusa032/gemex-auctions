-- 0042: The previous date of a rescheduled auction, shown in the "new schedule" email.
ALTER TABLE email_queue ADD COLUMN previous_at DATETIME NULL;
