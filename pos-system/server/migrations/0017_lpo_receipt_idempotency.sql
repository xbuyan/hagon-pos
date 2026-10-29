CREATE TABLE IF NOT EXISTS lpo_receipts (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    lpo_id TEXT NOT NULL REFERENCES local_purchase_orders(id) ON DELETE CASCADE,
    idempotency_key TEXT NOT NULL UNIQUE,
    device_id TEXT NOT NULL DEFAULT '',
    resulting_status TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);