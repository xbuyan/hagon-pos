ALTER TABLE lpo_items
    ALTER COLUMN product_id DROP NOT NULL;

ALTER TABLE lpo_items
    ADD COLUMN IF NOT EXISTS item_name TEXT;

UPDATE lpo_items lpi
SET item_name = p.name
FROM products p
WHERE lpi.product_id = p.id
  AND lpi.item_name IS NULL;

ALTER TABLE lpo_items
    ALTER COLUMN item_name SET NOT NULL;
