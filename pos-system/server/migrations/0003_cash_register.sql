CREATE TABLE IF NOT EXISTS till_sessions (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    store_id TEXT NOT NULL REFERENCES stores(id),
    terminal_id TEXT NOT NULL,
    device_id TEXT NOT NULL,
    cashier_id TEXT NOT NULL REFERENCES users(id),
    status TEXT NOT NULL CHECK (status IN ('OPEN', 'CLOSED')),
    opened_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    closed_at TIMESTAMP,
    opening_float_cents INTEGER NOT NULL CHECK (opening_float_cents >= 0),
    counted_cash_cents INTEGER CHECK (counted_cash_cents >= 0),
    variance_cents INTEGER,
    notes TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_till_one_open_per_terminal
    ON till_sessions(store_id, terminal_id) WHERE status = 'OPEN';
CREATE INDEX IF NOT EXISTS idx_till_sessions_store_opened
    ON till_sessions(store_id, opened_at DESC);

CREATE TABLE IF NOT EXISTS till_movements (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    till_session_id TEXT NOT NULL REFERENCES till_sessions(id),
    movement_type TEXT NOT NULL CHECK (movement_type IN ('OPENING_FLOAT', 'CASH_IN', 'CASH_OUT', 'PETTY_CASH', 'CASH_DROP')),
    amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
    reason TEXT NOT NULL,
    created_by TEXT NOT NULL REFERENCES users(id),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS till_sale_cash (
    sale_id TEXT PRIMARY KEY REFERENCES sales(id),
    till_session_id TEXT NOT NULL REFERENCES till_sessions(id),
    amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0)
);
CREATE INDEX IF NOT EXISTS idx_till_sale_cash_session ON till_sale_cash(till_session_id);
