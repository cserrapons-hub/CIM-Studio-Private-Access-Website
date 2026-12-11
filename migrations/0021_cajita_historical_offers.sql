CREATE TABLE cajita_historical_members (
  owner_hash TEXT PRIMARY KEY NOT NULL CHECK(length(owner_hash) = 64),
  contact_id TEXT NOT NULL UNIQUE
);

CREATE TABLE cajita_historical_offers (
  contact_id TEXT PRIMARY KEY NOT NULL REFERENCES cajita_historical_members(contact_id),
  stripe_customer_id TEXT NOT NULL UNIQUE,
  access_hash TEXT NOT NULL UNIQUE CHECK(length(access_hash) = 64),
  order_id TEXT UNIQUE REFERENCES cajita_orders(id)
);

ALTER TABLE cajita_orders ADD COLUMN historical_contact_id TEXT REFERENCES cajita_historical_offers(contact_id);
