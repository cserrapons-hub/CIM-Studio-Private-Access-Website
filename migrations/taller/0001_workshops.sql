-- Dedicated D1 binding: TALLER_DB (production) or TALLER_TEST_DB (preview).
CREATE TABLE workshop_editions (
 id TEXT PRIMARY KEY, revision INTEGER NOT NULL CHECK(revision>0),
 publication TEXT NOT NULL DEFAULT 'draft' CHECK(publication IN ('draft','published')),
 booking_state TEXT NOT NULL DEFAULT 'closed' CHECK(booking_state IN ('open','closed')),
 start1 TEXT, end1 TEXT, start2 TEXT, end2 TEXT,
 price_cents INTEGER CHECK(price_cents>0), capacity INTEGER CHECK(capacity>0),
 location TEXT, terms_ca TEXT, terms_es TEXT, terms_en TEXT,
 privacy_ca TEXT, privacy_es TEXT, privacy_en TEXT,
 collection_ca TEXT, collection_es TEXT, collection_en TEXT,
 attendance_ca TEXT, attendance_es TEXT, attendance_en TEXT,
 gifting_ca TEXT, gifting_es TEXT, gifting_en TEXT
);
CREATE TABLE workshop_reservations (
 id TEXT PRIMARY KEY, edition_id TEXT NOT NULL REFERENCES workshop_editions(id),
 edition_revision INTEGER NOT NULL, fingerprint TEXT NOT NULL, email_hash TEXT NOT NULL,
 contact_cipher TEXT NOT NULL, quantity INTEGER NOT NULL CHECK(quantity>0),
 language TEXT NOT NULL CHECK(language IN ('ca','es','en')),
 source TEXT NOT NULL CHECK(source IN ('instagram','direct','other')),
 price_cents INTEGER NOT NULL CHECK(price_cents>0), start1 TEXT NOT NULL, end1 TEXT NOT NULL, start2 TEXT NOT NULL, end2 TEXT NOT NULL,
 location TEXT NOT NULL, accepted_terms TEXT NOT NULL, accepted_privacy TEXT NOT NULL, accepted_at TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'requested' CHECK(state IN ('requested','confirmed','cancelled'))
);
CREATE UNIQUE INDEX workshop_active_email ON workshop_reservations(edition_id,email_hash) WHERE state IN ('requested','confirmed');
CREATE INDEX workshop_capacity ON workshop_reservations(edition_id,state);
CREATE TABLE workshop_rate_limits (id TEXT PRIMARY KEY, count INTEGER NOT NULL, expires_at INTEGER NOT NULL);
CREATE TABLE workshop_mail (
 reservation_id TEXT NOT NULL REFERENCES workshop_reservations(id), kind TEXT NOT NULL CHECK(kind IN ('customer','studio','confirmation')),
 state TEXT NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','sending','sent','review')),
 first_attempt INTEGER, lease_until INTEGER, accepted_at TEXT,
 PRIMARY KEY(reservation_id,kind)
);
CREATE TRIGGER workshop_mail_on_request AFTER INSERT ON workshop_reservations BEGIN
 INSERT INTO workshop_mail(reservation_id,kind) VALUES(NEW.id,'customer'),(NEW.id,'studio');
END;
CREATE TRIGGER workshop_mail_on_confirm AFTER UPDATE OF state ON workshop_reservations
 WHEN NEW.state='confirmed' AND OLD.state='requested'
 BEGIN INSERT OR IGNORE INTO workshop_mail(reservation_id,kind) VALUES(NEW.id,'confirmation'); END;
-- Never resurrect cancelled reservations: availability may have been used by someone else.
CREATE TRIGGER workshop_state_guard BEFORE UPDATE OF state ON workshop_reservations
 WHEN OLD.state='cancelled' AND NEW.state<>OLD.state OR OLD.state='confirmed' AND NEW.state='requested'
 BEGIN SELECT RAISE(ABORT,'invalid_transition'); END;
CREATE TRIGGER workshop_capacity_guard BEFORE INSERT ON workshop_reservations
 WHEN NEW.state IN ('requested','confirmed') AND NEW.quantity+
 COALESCE((SELECT SUM(quantity) FROM workshop_reservations WHERE edition_id=NEW.edition_id AND state IN ('requested','confirmed')),0)>
 (SELECT capacity FROM workshop_editions WHERE id=NEW.edition_id)
 BEGIN SELECT RAISE(ABORT,'capacity'); END;
CREATE TRIGGER workshop_capacity_edit BEFORE UPDATE OF capacity ON workshop_editions
 WHEN NEW.capacity < COALESCE((SELECT SUM(quantity) FROM workshop_reservations WHERE edition_id=NEW.id AND state IN ('requested','confirmed')),0)
 BEGIN SELECT RAISE(ABORT,'capacity'); END;
CREATE VIEW workshop_conversion_counts AS
 SELECT edition_id, source, COUNT(*) AS requests, SUM(quantity) AS seats,
 SUM(CASE WHEN state='confirmed' THEN quantity ELSE 0 END) AS confirmed_seats
 FROM workshop_reservations GROUP BY edition_id,source;
