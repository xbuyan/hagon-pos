BEGIN;

-- =========================================================
-- STORES
-- =========================================================

CREATE TABLE IF NOT EXISTS stores (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT UNIQUE NOT NULL,
    location TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO stores (name, location)
VALUES ('Main Store', 'Nairobi')
ON CONFLICT (name) DO NOTHING;


-- =========================================================
-- ROLES
-- =========================================================

CREATE TABLE IF NOT EXISTS roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT UNIQUE NOT NULL,
    description TEXT
);

INSERT INTO roles (name, description) VALUES
('admin', 'Administrator with full system privileges'),
('manager', 'Store manager for sales and inventory'),
('cashier', 'Cashier handling POS transactions'),
('procurement', 'Procurement officer for purchasing stock'),
('storekeeper', 'Storekeeper managing inventory movements')
ON CONFLICT (name) DO NOTHING;


-- =========================================================
-- PERMISSIONS
-- =========================================================

CREATE TABLE IF NOT EXISTS permissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT UNIQUE NOT NULL,
    description TEXT
);

INSERT INTO permissions (name, description) VALUES
('procurement:create', 'Create purchase requisitions'),
('procurement:approve', 'Approve purchase requisitions'),
('procurement:lpo_manage', 'Manage LPOs and receive goods'),
('sales:create', 'Create sales transactions'),
('sales:void', 'Void existing sales transactions'),
('sales:view', 'View sales records'),
('inventory:manage', 'CRUD product and adjust stock levels'),
('inventory:view', 'View product catalog and stock levels'),
('users:manage', 'Manage staff accounts and roles'),
('settings:manage', 'Manage system settings')
ON CONFLICT (name) DO NOTHING;


-- =========================================================
-- ROLE PERMISSIONS
-- =========================================================

CREATE TABLE IF NOT EXISTS role_permissions (
    role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    permission_id UUID NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
    PRIMARY KEY (role_id, permission_id)
);

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.name = 'admin'
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p
    ON p.name IN (
        'sales:create',
        'sales:void',
        'sales:view',
        'inventory:manage',
        'inventory:view'
    )
WHERE r.name = 'manager'
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p
    ON p.name IN (
        'sales:create',
        'inventory:view'
    )
WHERE r.name = 'cashier'
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p
    ON p.name IN (
        'procurement:create',
        'procurement:approve',
        'procurement:lpo_manage',
        'inventory:view'
    )
WHERE r.name = 'procurement'
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p
    ON p.name IN (
        'inventory:manage',
        'inventory:view',
        'procurement:lpo_manage'
    )
WHERE r.name = 'storekeeper'
ON CONFLICT DO NOTHING;


-- =========================================================
-- USERS
-- =========================================================

ALTER TABLE users
ADD COLUMN IF NOT EXISTS role_id UUID REFERENCES roles(id);

ALTER TABLE users
ADD COLUMN IF NOT EXISTS store_id UUID REFERENCES stores(id);

ALTER TABLE users
ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'active';

-- If your old role column exists, keep it for migration compatibility.
UPDATE users
SET role_id = (
    SELECT r.id
    FROM roles r
    WHERE r.name = users.role
)
WHERE role_id IS NULL
  AND role IS NOT NULL;

UPDATE users
SET store_id = (
    SELECT id FROM stores ORDER BY created_at LIMIT 1
)
WHERE store_id IS NULL;

UPDATE users
SET status = 'active'
WHERE status IS NULL;


-- =========================================================
-- SALES
-- =========================================================

ALTER TABLE sales
ADD COLUMN IF NOT EXISTS store_id UUID REFERENCES stores(id);

UPDATE sales
SET store_id = (
    SELECT id FROM stores ORDER BY created_at LIMIT 1
)
WHERE store_id IS NULL;


-- =========================================================
-- STOCK LEVELS
-- =========================================================

CREATE TABLE IF NOT EXISTS stock_levels (
    product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    warehouse_id UUID NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
    quantity_on_hand INTEGER NOT NULL DEFAULT 0,
    quantity_reserved INTEGER NOT NULL DEFAULT 0,

    PRIMARY KEY (product_id, warehouse_id)
);

INSERT INTO stock_levels (
    product_id,
    warehouse_id,
    quantity_on_hand
)
SELECT
    p.id,
    s.id,
    p.stock_qty
FROM products p
CROSS JOIN stores s
ON CONFLICT (product_id, warehouse_id) DO NOTHING;


-- =========================================================
-- STOCK MOVEMENTS
-- =========================================================

-- Existing table from your original schema.
-- Keep change_qty as the canonical quantity column.

ALTER TABLE stock_movements
    ADD COLUMN IF NOT EXISTS warehouse_id UUID REFERENCES stores(id),
    ADD COLUMN IF NOT EXISTS movement_type TEXT,
    ADD COLUMN IF NOT EXISTS reference_type TEXT;

-- Ensure existing rows have valid movement types.
UPDATE stock_movements
SET movement_type =
    CASE
        WHEN reason = 'sale' THEN 'sale'
        WHEN reason = 'restock' THEN 'purchase'
        WHEN reason = 'adjustment' THEN 'adjustment'
        WHEN reason = 'void' THEN 'return'
        ELSE 'adjustment'
    END
WHERE movement_type IS NULL;

UPDATE stock_movements
SET warehouse_id = (
    SELECT id
    FROM stores
    ORDER BY created_at
    LIMIT 1
)
WHERE warehouse_id IS NULL;

UPDATE stock_movements
SET reference_type = 'sale'
WHERE reason = 'sale'
  AND reference_type IS NULL;


-- Add constraints to the new columns.
ALTER TABLE stock_movements
DROP CONSTRAINT IF EXISTS stock_movements_movement_type_check;

ALTER TABLE stock_movements
ADD CONSTRAINT stock_movements_movement_type_check
CHECK (
    movement_type IN (
        'sale',
        'purchase',
        'adjustment',
        'transfer',
        'return'
    )
);


-- =========================================================
-- PAYMENTS
-- =========================================================

CREATE TABLE IF NOT EXISTS payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sale_id UUID NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
    method TEXT NOT NULL CHECK (
        method IN ('cash', 'card', 'mpesa', 'other')
    ),
    amount_cents BIGINT NOT NULL,
    reference TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO payments (
    sale_id,
    method,
    amount_cents
)
SELECT
    s.id,
    s.payment_method,
    s.total_cents
FROM sales s
WHERE NOT EXISTS (
    SELECT 1
    FROM payments p
    WHERE p.sale_id = s.id
);


-- =========================================================
-- RETURNS
-- =========================================================

CREATE TABLE IF NOT EXISTS sale_returns (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sale_id UUID NOT NULL REFERENCES sales(id),
    returned_by UUID NOT NULL REFERENCES users(id),
    reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sale_return_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    return_id UUID NOT NULL REFERENCES sale_returns(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES products(id),
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    refund_amount_cents BIGINT NOT NULL
);


-- =========================================================
-- AUDIT LOGS
-- =========================================================

CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    entity TEXT NOT NULL,
    entity_id UUID,
    diff JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);


-- =========================================================
-- SETTINGS
-- =========================================================

CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value JSONB NOT NULL
);

INSERT INTO settings (key, value)
VALUES
(
    'store_info',
    '{
        "name": "Hagon POS",
        "currency": "KES",
        "tax_rate": 0.16,
        "footer": "Thank you for shopping with us!"
    }'::jsonb
),
(
    'low_stock_threshold',
    '5'::jsonb
)
ON CONFLICT (key) DO NOTHING;


-- =========================================================
-- SUPPLIERS
-- =========================================================

CREATE TABLE IF NOT EXISTS suppliers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT UNIQUE NOT NULL,
    contact TEXT,
    payment_terms TEXT,
    lead_time_days INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);


-- =========================================================
-- PURCHASE REQUISITIONS
-- =========================================================

CREATE TABLE IF NOT EXISTS purchase_requisitions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    requested_by UUID NOT NULL REFERENCES users(id),
    store_id UUID NOT NULL REFERENCES stores(id),
    status TEXT NOT NULL CHECK (
        status IN (
            'draft',
            'pending_approval',
            'approved',
            'converted_to_lpo',
            'rejected'
        )
    ),
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS purchase_requisition_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    pr_id UUID NOT NULL
        REFERENCES purchase_requisitions(id)
        ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES products(id),
    quantity_requested INTEGER NOT NULL CHECK (quantity_requested > 0),
    estimated_unit_cost BIGINT NOT NULL CHECK (estimated_unit_cost >= 0)
);


-- =========================================================
-- LPO
-- =========================================================

CREATE SEQUENCE IF NOT EXISTS lpo_number_seq;

CREATE TABLE IF NOT EXISTS local_purchase_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    pr_id UUID REFERENCES purchase_requisitions(id) ON DELETE SET NULL,
    supplier_id UUID NOT NULL REFERENCES suppliers(id) ON DELETE CASCADE,
    status TEXT NOT NULL CHECK (
        status IN (
            'draft',
            'sent',
            'partially_received',
            'received',
            'cancelled'
        )
    ),
    expected_date TIMESTAMPTZ,
    total_amount BIGINT NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
    created_by UUID NOT NULL REFERENCES users(id),
    lpo_number TEXT UNIQUE NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS lpo_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lpo_id UUID NOT NULL
        REFERENCES local_purchase_orders(id)
        ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES products(id),
    quantity_ordered INTEGER NOT NULL CHECK (quantity_ordered > 0),
    quantity_received INTEGER NOT NULL DEFAULT 0 CHECK (quantity_received >= 0),
    unit_cost BIGINT NOT NULL CHECK (unit_cost >= 0),
    line_total BIGINT NOT NULL CHECK (line_total >= 0)
);


-- =========================================================
-- PRODUCT EXTRAS
-- =========================================================

ALTER TABLE products
ADD COLUMN IF NOT EXISTS barcode TEXT;

ALTER TABLE products
ADD COLUMN IF NOT EXISTS unit TEXT DEFAULT 'pcs';

CREATE UNIQUE INDEX IF NOT EXISTS idx_products_barcode
ON products(barcode)
WHERE barcode IS NOT NULL;


-- =========================================================
-- INDEXES
-- =========================================================

CREATE INDEX IF NOT EXISTS idx_products_category
ON products(category_id);

CREATE INDEX IF NOT EXISTS idx_sales_cashier
ON sales(cashier_id);

CREATE INDEX IF NOT EXISTS idx_sales_store
ON sales(store_id);

CREATE INDEX IF NOT EXISTS idx_sales_created_at
ON sales(created_at);

CREATE INDEX IF NOT EXISTS idx_sale_items_sale
ON sale_items(sale_id);

CREATE INDEX IF NOT EXISTS idx_stock_movements_product
ON stock_movements(product_id);

CREATE INDEX IF NOT EXISTS idx_stock_movements_store
ON stock_movements(warehouse_id);

CREATE INDEX IF NOT EXISTS idx_stock_movements_reference
ON stock_movements(reference_id);

CREATE INDEX IF NOT EXISTS idx_payments_sale
ON payments(sale_id);

COMMIT;