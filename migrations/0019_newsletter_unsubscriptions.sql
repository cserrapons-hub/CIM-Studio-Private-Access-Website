CREATE TABLE newsletter_unsubscriptions (
  owner_hash TEXT PRIMARY KEY REFERENCES referral_owners(owner_hash),
  token_hash TEXT NOT NULL UNIQUE,
  withdrawn_at TEXT,
  synced_at TEXT,
  next_attempt INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_newsletter_unsubscriptions_due ON newsletter_unsubscriptions(next_attempt)
 WHERE withdrawn_at IS NOT NULL AND synced_at IS NULL;
