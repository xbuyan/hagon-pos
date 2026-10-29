ALTER TABLE goods_received_note_items
    ADD COLUMN quality_released_qty INTEGER NOT NULL DEFAULT 0 CHECK (quality_released_qty >= 0);

ALTER TABLE sale_return_items
    ADD COLUMN quality_released_qty INTEGER NOT NULL DEFAULT 0 CHECK (quality_released_qty >= 0);

UPDATE goods_received_note_items
SET quality_released_qty = MAX(received_qty - damaged_qty - rejected_qty + free_qty, 0);

UPDATE sale_return_items
SET quality_released_qty = quantity;