CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    recipient_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category TEXT NOT NULL CHECK (category IN (
        'low_stock', 'expiry', 'payment', 'failed_payment', 'customer_credit',
        'supplier', 'purchase_approval', 'expense_approval', 'refund',
        'suspicious_activity', 'sales_target', 'invoice_overdue', 'payroll',
        'maintenance', 'employee_leave'
    )),
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    link TEXT,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    read_at TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient_unread
    ON notifications(recipient_id, read_at, created_at DESC);
