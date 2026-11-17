ALTER TABLE lpo_items ADD COLUMN unit TEXT NOT NULL DEFAULT 'pcs';
UPDATE lpo_items SET unit = COALESCE((SELECT products.unit FROM products WHERE products.id = lpo_items.product_id), 'pcs');

ALTER TABLE goods_received_note_items ADD COLUMN unit TEXT NOT NULL DEFAULT 'pcs';
UPDATE goods_received_note_items SET unit = COALESCE((SELECT products.unit FROM products WHERE products.id = goods_received_note_items.product_id), 'pcs');

ALTER TABLE assets ADD COLUMN condition TEXT NOT NULL DEFAULT 'good';
ALTER TABLE assets ADD COLUMN remarks TEXT NOT NULL DEFAULT '';