CREATE TABLE registrations_trilingual (
 id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('samples','careers')),
 subject_hash TEXT NOT NULL, fingerprint TEXT NOT NULL, encrypted_data TEXT,
 state TEXT NOT NULL CHECK(state IN ('pending','active','withdrawn','expired')),
 consent_request TEXT NOT NULL, consent_at TEXT NOT NULL, consent_version TEXT NOT NULL,
 consent_text TEXT NOT NULL, language TEXT NOT NULL CHECK(language IN ('ca','es','en')),
 unsubscribe_hash TEXT UNIQUE, confirmed_at TEXT, review_due TEXT NOT NULL, updated_at TEXT NOT NULL
);
INSERT INTO registrations_trilingual (id, kind, subject_hash, fingerprint, encrypted_data, state, consent_request, consent_at, consent_version, consent_text, language, unsubscribe_hash, confirmed_at, review_due, updated_at)
SELECT id, kind, subject_hash, fingerprint, encrypted_data, state, consent_request, consent_at, consent_version, consent_text, language, unsubscribe_hash, confirmed_at, review_due, updated_at FROM registrations;
DROP TABLE registrations;
ALTER TABLE registrations_trilingual RENAME TO registrations;
CREATE INDEX registrations_review ON registrations(state,review_due);
