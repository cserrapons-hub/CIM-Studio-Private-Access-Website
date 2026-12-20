ALTER TABLE newsletter_unsubscriptions ADD COLUMN restored_at TEXT;
CREATE TABLE newsletter_reconsents (
 request_id TEXT PRIMARY KEY REFERENCES newsletter_consent_requests(request_id),
 owner_hash TEXT NOT NULL REFERENCES newsletter_unsubscriptions(owner_hash),
 withdrawn_at TEXT NOT NULL,
 restored_at TEXT NOT NULL
);
