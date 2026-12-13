-- Symptom Diary reminders. Holds no food, symptom or health data: only where to send a reminder and when.
CREATE TABLE IF NOT EXISTS devices (
  id TEXT PRIMARY KEY,            -- random id the app gets when it signs up
  token_hash TEXT NOT NULL,       -- SHA-256 of the device's secret token (the token itself is never stored)
  endpoint TEXT NOT NULL UNIQUE,  -- push address from the browser (Google, Mozilla, Apple or Microsoft)
  p256dh TEXT NOT NULL,           -- the browser's public key, used to encrypt messages
  auth TEXT NOT NULL,             -- the browser's auth secret
  created INTEGER NOT NULL,
  seen INTEGER NOT NULL,          -- last time the app checked in; devices quiet for 60 days are removed
  last_test INTEGER NOT NULL DEFAULT 0
);

-- One-off reminders, like "30 minutes after the meal with random id abc". Deleted once sent or 2 hours late.
CREATE TABLE IF NOT EXISTS pending (
  device TEXT NOT NULL,
  rid TEXT NOT NULL,              -- m:<random meal id>:30 or m:<random meal id>:60, or test
  at INTEGER NOT NULL,            -- when it is due (ms since 1970)
  tries INTEGER NOT NULL DEFAULT 0,
  next_try INTEGER NOT NULL,      -- when to (re)try sending
  PRIMARY KEY (device, rid)
);
CREATE INDEX IF NOT EXISTS pending_next ON pending (next_try);
