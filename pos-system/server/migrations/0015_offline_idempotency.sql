ALTER TABLE sales ADD COLUMN local_transaction_id TEXT;
ALTER TABLE sales ADD COLUMN device_id TEXT NOT NULL DEFAULT '';
CREATE UNIQUE INDEX IF NOT EXISTS idx_sales_local_transaction
    ON sales(local_transaction_id)
    WHERE local_transaction_id IS NOT NULL AND local_transaction_id <> '';

ALTER TABLE local_purchase_orders ADD COLUMN idempotency_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_lpos_idempotency_key
    ON local_purchase_orders(idempotency_key)
    WHERE idempotency_key IS NOT NULL AND idempotency_key <> '';