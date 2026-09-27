ALTER TABLE lpo_items RENAME TO lpo_items_previous;

CREATE TABLE lpo_items (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    lpo_id TEXT NOT NULL REFERENCES local_purchase_orders(id) ON DELETE CASCADE,
    product_id TEXT REFERENCES products(id),
    item_name TEXT NOT NULL,
    quantity_ordered INTEGER NOT NULL CHECK (quantity_ordered > 0),
    quantity_received INTEGER NOT NULL DEFAULT 0 CHECK (quantity_received >= 0),
    unit_cost INTEGER NOT NULL CHECK (unit_cost >= 0),
    line_total INTEGER NOT NULL CHECK (line_total >= 0)
);

INSERT INTO lpo_items (
    id, lpo_id, product_id, item_name, quantity_ordered, quantity_received, unit_cost, line_total
)
SELECT old.id, old.lpo_id, old.product_id, products.name, old.quantity_ordered,
       old.quantity_received, old.unit_cost, old.line_total
FROM lpo_items_previous old
JOIN products ON products.id = old.product_id;

DROP TABLE lpo_items_previous;
