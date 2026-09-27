CREATE TABLE IF NOT EXISTS sale_return_payments (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    return_id TEXT NOT NULL REFERENCES sale_returns(id) ON DELETE CASCADE,
    method TEXT NOT NULL CHECK (method IN ('cash', 'card', 'mpesa', 'other')),
    amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
    reference TEXT,
    till_session_id TEXT REFERENCES till_sessions(id),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_sale_return_payments_till
    ON sale_return_payments(till_session_id, method);
