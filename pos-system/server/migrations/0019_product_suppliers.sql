ALTER TABLE products
    ADD COLUMN supplier_id TEXT REFERENCES suppliers(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_products_supplier ON products(supplier_id);
