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

CREATE TABLE newsletter_consent_requests_trilingual (
 request_id TEXT PRIMARY KEY,
 subject_hash TEXT NOT NULL,
 accepted_at TEXT NOT NULL,
 purpose TEXT NOT NULL CHECK(purpose='newsletter-private-access'),
 language TEXT NOT NULL CHECK(language IN ('ca','es','en')),
 consent_text TEXT NOT NULL,
 policy_version TEXT NOT NULL,
 custom_field_id TEXT NOT NULL,
 custom_value TEXT NOT NULL,
 encrypted_email TEXT NOT NULL,
 evidence_mac TEXT NOT NULL
);
INSERT INTO newsletter_consent_requests_trilingual (request_id, subject_hash, accepted_at, purpose, language, consent_text, policy_version, custom_field_id, custom_value, encrypted_email, evidence_mac)
SELECT request_id, subject_hash, accepted_at, purpose, language, consent_text, policy_version, custom_field_id, custom_value, encrypted_email, evidence_mac FROM newsletter_consent_requests;
DROP TABLE newsletter_consent_requests;
ALTER TABLE newsletter_consent_requests_trilingual RENAME TO newsletter_consent_requests;
