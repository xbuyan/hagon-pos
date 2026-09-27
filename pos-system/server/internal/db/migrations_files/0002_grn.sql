CREATE TABLE IF NOT EXISTS goods_received_notes (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    grn_number TEXT NOT NULL UNIQUE,
    idempotency_key TEXT NOT NULL,
    device_id TEXT NOT NULL,
    store_id TEXT NOT NULL REFERENCES stores(id),
    supplier_id TEXT NOT NULL REFERENCES suppliers(id),
    po_number TEXT,
    delivery_note_no TEXT,
    supplier_invoice_no TEXT,
    warehouse_location TEXT NOT NULL,
    receiving_date TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    freight_cents INTEGER NOT NULL DEFAULT 0 CHECK (freight_cents >= 0),
    total_value_cents INTEGER NOT NULL CHECK (total_value_cents >= 0),
    notes TEXT,
    received_by TEXT NOT NULL REFERENCES users(id),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (store_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS goods_received_note_items (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    grn_id TEXT NOT NULL REFERENCES goods_received_notes(id) ON DELETE CASCADE,
    product_id TEXT NOT NULL REFERENCES products(id),
    product_name TEXT NOT NULL,
    product_sku TEXT NOT NULL,
    expected_qty INTEGER NOT NULL DEFAULT 0 CHECK (expected_qty >= 0),
    received_qty INTEGER NOT NULL CHECK (received_qty >= 0),
    damaged_qty INTEGER NOT NULL DEFAULT 0 CHECK (damaged_qty >= 0),
    rejected_qty INTEGER NOT NULL DEFAULT 0 CHECK (rejected_qty >= 0),
    free_qty INTEGER NOT NULL DEFAULT 0 CHECK (free_qty >= 0),
    unit_cost_cents INTEGER NOT NULL CHECK (unit_cost_cents >= 0),
    line_total_cents INTEGER NOT NULL CHECK (line_total_cents >= 0),
    batch_number TEXT,
    expiry_date TEXT
);

CREATE INDEX IF NOT EXISTS idx_grn_store_date
    ON goods_received_notes(store_id, receiving_date DESC);
CREATE INDEX IF NOT EXISTS idx_grn_items_grn
    ON goods_received_note_items(grn_id);
