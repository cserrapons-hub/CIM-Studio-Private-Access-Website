CREATE TABLE IF NOT EXISTS cajita_production_sync (
 order_id TEXT PRIMARY KEY REFERENCES cajita_orders(id),
 stripe_session TEXT NOT NULL UNIQUE,
 stripe_payment TEXT NOT NULL UNIQUE,
 paid_at INTEGER NOT NULL,
 next_attempt INTEGER NOT NULL,
 attempts INTEGER NOT NULL DEFAULT 0,
 lease_until INTEGER NOT NULL DEFAULT 0,
 lease_token TEXT,
 production_order_id INTEGER,
 delivered_at INTEGER,
 alerted_at INTEGER,
 last_error TEXT
);
CREATE INDEX IF NOT EXISTS cajita_production_due
 ON cajita_production_sync(delivered_at,next_attempt);
CREATE TABLE IF NOT EXISTS cajita_production_attempts (
 order_id TEXT NOT NULL REFERENCES cajita_production_sync(order_id),
 attempt INTEGER NOT NULL,
 logged_at INTEGER NOT NULL,
 result TEXT NOT NULL,
 PRIMARY KEY(order_id,attempt)
);
