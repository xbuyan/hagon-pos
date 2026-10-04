ALTER TABLE quality_inspections ADD COLUMN product_id TEXT REFERENCES products(id) ON DELETE SET NULL;
ALTER TABLE quality_inspections ADD COLUMN quantity_inspected INTEGER NOT NULL DEFAULT 0 CHECK (quantity_inspected >= 0);
ALTER TABLE quality_inspections ADD COLUMN quantity_released INTEGER NOT NULL DEFAULT 0 CHECK (quantity_released >= 0 AND quantity_released <= quantity_inspected);
CREATE INDEX IF NOT EXISTS idx_quality_inspections_lpo_release
    ON quality_inspections (reference, product_id, status, inspected_at);

INSERT OR IGNORE INTO roles (name, description)
VALUES ('quality_control_officer', 'Quality Control Officer responsible for inspection and release decisions');

INSERT OR IGNORE INTO permissions (name, description)
VALUES ('quality:inspect', 'Record quality inspections and approve stock release');

INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
WHERE r.name = 'quality_control_officer' AND p.name = 'quality:inspect';