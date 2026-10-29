ALTER TABLE sale_items ADD COLUMN unit TEXT NOT NULL DEFAULT 'pcs';
UPDATE sale_items
SET unit = COALESCE((SELECT products.unit FROM products WHERE products.id = sale_items.product_id), 'pcs');