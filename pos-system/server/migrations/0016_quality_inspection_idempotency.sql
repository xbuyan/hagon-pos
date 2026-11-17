ALTER TABLE quality_inspections ADD COLUMN idempotency_key TEXT;
ALTER TABLE quality_inspections ADD COLUMN device_id TEXT NOT NULL DEFAULT '';
CREATE UNIQUE INDEX IF NOT EXISTS idx_quality_inspections_idempotency
    ON quality_inspections(idempotency_key)
    WHERE idempotency_key IS NOT NULL AND idempotency_key <> '';