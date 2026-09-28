INSERT INTO stock_levels (product_id, warehouse_id, quantity_on_hand)
SELECT p.id, (SELECT id FROM stores ORDER BY created_at LIMIT 1), p.stock_qty
FROM products p
WHERE p.stock_qty > 0
  AND NOT EXISTS (
      SELECT 1 FROM stock_levels sl WHERE sl.product_id = p.id
  )
  AND EXISTS (SELECT 1 FROM stores);
