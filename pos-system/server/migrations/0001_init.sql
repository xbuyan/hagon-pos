PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS stores (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    name TEXT UNIQUE NOT NULL,
    location TEXT,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT OR IGNORE INTO stores (name, location) VALUES ('Main Store', 'Nairobi');

CREATE TABLE IF NOT EXISTS roles (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    name TEXT UNIQUE NOT NULL,
    description TEXT
);
INSERT OR IGNORE INTO roles (name, description) VALUES
    ('admin', 'Administrator with full system privileges'),
    ('manager', 'Store manager for sales and inventory'),
    ('cashier', 'Cashier handling POS transactions'),
    ('procurement', 'Procurement officer for purchasing stock'),
    ('storekeeper', 'Storekeeper managing inventory movements');

CREATE TABLE IF NOT EXISTS permissions (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    name TEXT UNIQUE NOT NULL,
    description TEXT
);
INSERT OR IGNORE INTO permissions (name, description) VALUES
    ('procurement:create', 'Create purchase requisitions'),
    ('procurement:approve', 'Approve purchase requisitions'),
    ('procurement:lpo_manage', 'Manage LPOs and receive goods'),
    ('sales:create', 'Create sales transactions'),
    ('sales:void', 'Void existing sales transactions'),
    ('sales:view', 'View sales records'),
    ('inventory:manage', 'CRUD product and adjust stock levels'),
    ('inventory:view', 'View product catalog and stock levels'),
    ('users:manage', 'Manage staff accounts and roles'),
    ('settings:manage', 'Manage system settings');

CREATE TABLE IF NOT EXISTS role_permissions (
    role_id TEXT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    permission_id TEXT NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
    PRIMARY KEY (role_id, permission_id)
);
INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p WHERE r.name = 'admin';
INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.name IN
    ('sales:create', 'sales:void', 'sales:view', 'inventory:manage', 'inventory:view')
WHERE r.name = 'manager';
INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.name IN ('sales:create', 'inventory:view')
WHERE r.name = 'cashier';
INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.name IN
    ('procurement:create', 'procurement:approve', 'procurement:lpo_manage', 'inventory:view')
WHERE r.name = 'procurement';
INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.name IN
    ('inventory:manage', 'inventory:view', 'procurement:lpo_manage')
WHERE r.name = 'storekeeper';

CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin', 'manager', 'cashier', 'procurement', 'storekeeper')),
    role_id TEXT REFERENCES roles(id),
    store_id TEXT REFERENCES stores(id),
    status TEXT NOT NULL DEFAULT 'active',
    active INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS categories (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    name TEXT NOT NULL UNIQUE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    sku TEXT UNIQUE NOT NULL,
    barcode TEXT UNIQUE,
    name TEXT NOT NULL,
    category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
    unit TEXT NOT NULL DEFAULT 'pcs',
    price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
    cost_cents INTEGER NOT NULL DEFAULT 0,
    stock_qty INTEGER NOT NULL DEFAULT 0,
    reorder_level INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS sales (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    receipt_no TEXT UNIQUE NOT NULL,
    cashier_id TEXT NOT NULL REFERENCES users(id),
    store_id TEXT REFERENCES stores(id),
    customer_name TEXT,
    customer_phone TEXT,
    notes TEXT,
    subtotal_cents INTEGER NOT NULL,
    discount_cents INTEGER NOT NULL DEFAULT 0,
    tax_cents INTEGER NOT NULL DEFAULT 0,
    total_cents INTEGER NOT NULL,
    payment_method TEXT NOT NULL CHECK (payment_method IN ('cash', 'card', 'mpesa', 'other')),
    amount_tendered_cents INTEGER,
    change_cents INTEGER,
    status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'voided', 'refunded')),
    printed INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS sale_items (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    sale_id TEXT NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
    product_id TEXT NOT NULL REFERENCES products(id),
    product_name TEXT NOT NULL,
    unit_price_cents INTEGER NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    line_total_cents INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS stock_movements (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    product_id TEXT NOT NULL REFERENCES products(id),
    warehouse_id TEXT REFERENCES stores(id),
    change_qty INTEGER NOT NULL,
    reason TEXT NOT NULL,
    movement_type TEXT,
    reference_type TEXT,
    reference_id TEXT,
    created_by TEXT REFERENCES users(id),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS stock_levels (
    product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    warehouse_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
    quantity_on_hand INTEGER NOT NULL DEFAULT 0,
    quantity_reserved INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (product_id, warehouse_id)
);

CREATE TABLE IF NOT EXISTS payments (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    sale_id TEXT NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
    method TEXT NOT NULL CHECK (method IN ('cash', 'card', 'mpesa', 'other')),
    amount_cents INTEGER NOT NULL,
    reference TEXT,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS sale_returns (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    sale_id TEXT NOT NULL REFERENCES sales(id),
    returned_by TEXT NOT NULL REFERENCES users(id),
    reason TEXT,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS sale_return_items (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    return_id TEXT NOT NULL REFERENCES sale_returns(id) ON DELETE CASCADE,
    product_id TEXT NOT NULL REFERENCES products(id),
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    refund_amount_cents INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS maintenance_equipment (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    name TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'Equipment',
    asset_type TEXT NOT NULL DEFAULT 'Machine',
    model TEXT,
    serial_number TEXT,
    manufacturer TEXT,
    location TEXT,
    assigned_to TEXT,
    status TEXT NOT NULL DEFAULT 'operational' CHECK (status IN ('operational', 'maintenance', 'downtime', 'retired')),
    notes TEXT,
    last_service_at TIMESTAMP,
    next_service_at TIMESTAMP,
    warranty_until TIMESTAMP,
    downtime_hours INTEGER NOT NULL DEFAULT 0,
    maintenance_cost_cents INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS maintenance_requests (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    equipment_id TEXT REFERENCES maintenance_equipment(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    request_type TEXT NOT NULL CHECK (request_type IN ('preventive', 'corrective', 'inspection')),
    priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'critical')),
    requested_by TEXT NOT NULL REFERENCES users(id),
    description TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'approved', 'in_progress', 'completed', 'rejected')),
    requested_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    resolved_at TIMESTAMP
);

CREATE TABLE IF NOT EXISTS maintenance_work_orders (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    request_id TEXT REFERENCES maintenance_requests(id) ON DELETE SET NULL,
    equipment_id TEXT REFERENCES maintenance_equipment(id) ON DELETE SET NULL,
    work_type TEXT NOT NULL CHECK (work_type IN ('preventive', 'corrective', 'inspection')),
    technician TEXT,
    priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'critical')),
    status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'in_progress', 'completed', 'cancelled')),
    scheduled_for TIMESTAMP,
    completed_at TIMESTAMP,
    labour_cost_cents INTEGER NOT NULL DEFAULT 0,
    parts_cost_cents INTEGER NOT NULL DEFAULT 0,
    total_cost_cents INTEGER NOT NULL DEFAULT 0,
    notes TEXT,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS maintenance_spare_parts (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    equipment_id TEXT REFERENCES maintenance_equipment(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    part_number TEXT,
    qty_on_hand INTEGER NOT NULL DEFAULT 0,
    reorder_level INTEGER NOT NULL DEFAULT 0,
    unit_cost_cents INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS maintenance_history (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    equipment_id TEXT NOT NULL REFERENCES maintenance_equipment(id) ON DELETE CASCADE,
    work_order_id TEXT REFERENCES maintenance_work_orders(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    details TEXT,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    entity TEXT NOT NULL,
    entity_id TEXT,
    diff TEXT,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
INSERT OR IGNORE INTO settings (key, value) VALUES
    ('store_info', '{"name":"Hagon POS","currency":"KES","tax_rate":0.16,"footer":"Thank you for shopping with us!"}'),
    ('low_stock_threshold', '5');

CREATE TABLE IF NOT EXISTS suppliers (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    name TEXT UNIQUE NOT NULL,
    contact TEXT,
    payment_terms TEXT,
    lead_time_days INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS purchase_requisitions (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    requested_by TEXT NOT NULL REFERENCES users(id),
    store_id TEXT NOT NULL REFERENCES stores(id),
    status TEXT NOT NULL CHECK (status IN ('draft', 'pending_approval', 'approved', 'converted_to_lpo', 'rejected')),
    notes TEXT,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS purchase_requisition_items (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    pr_id TEXT NOT NULL REFERENCES purchase_requisitions(id) ON DELETE CASCADE,
    product_id TEXT NOT NULL REFERENCES products(id),
    quantity_requested INTEGER NOT NULL CHECK (quantity_requested > 0),
    estimated_unit_cost INTEGER NOT NULL CHECK (estimated_unit_cost >= 0)
);

CREATE TABLE IF NOT EXISTS local_purchase_orders (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    pr_id TEXT REFERENCES purchase_requisitions(id) ON DELETE SET NULL,
    supplier_id TEXT NOT NULL REFERENCES suppliers(id) ON DELETE CASCADE,
    status TEXT NOT NULL CHECK (status IN ('draft', 'sent', 'partially_received', 'received', 'cancelled')),
    expected_date TIMESTAMP,
    total_amount INTEGER NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
    created_by TEXT NOT NULL REFERENCES users(id),
    lpo_number TEXT UNIQUE NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS lpo_items (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    lpo_id TEXT NOT NULL REFERENCES local_purchase_orders(id) ON DELETE CASCADE,
    product_id TEXT NOT NULL REFERENCES products(id),
    quantity_ordered INTEGER NOT NULL CHECK (quantity_ordered > 0),
    quantity_received INTEGER NOT NULL DEFAULT 0 CHECK (quantity_received >= 0),
    unit_cost INTEGER NOT NULL CHECK (unit_cost >= 0),
    line_total INTEGER NOT NULL CHECK (line_total >= 0)
);

CREATE TABLE IF NOT EXISTS mpesa_stk_transactions (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    created_by TEXT NOT NULL REFERENCES users(id),
    phone TEXT NOT NULL,
    amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
    merchant_request_id TEXT,
    checkout_request_id TEXT UNIQUE,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'failed')),
    result_description TEXT,
    mpesa_receipt TEXT,
    sale_id TEXT REFERENCES sales(id),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS customers (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    store_id TEXT NOT NULL REFERENCES stores(id),
    created_by TEXT NOT NULL REFERENCES users(id),
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    email TEXT,
    loyalty_points INTEGER NOT NULL DEFAULT 0 CHECK (loyalty_points >= 0),
    credit_limit_cents INTEGER NOT NULL DEFAULT 0 CHECK (credit_limit_cents >= 0),
    balance_cents INTEGER NOT NULL DEFAULT 0 CHECK (balance_cents >= 0),
    vip_level TEXT NOT NULL DEFAULT 'regular' CHECK (vip_level IN ('regular', 'silver', 'gold', 'vip')),
    active INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (store_id, phone)
);

CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id);
CREATE INDEX IF NOT EXISTS idx_products_barcode ON products(barcode) WHERE barcode IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_sales_cashier ON sales(cashier_id);
CREATE INDEX IF NOT EXISTS idx_sales_store ON sales(store_id);
CREATE INDEX IF NOT EXISTS idx_sales_created_at ON sales(created_at);
CREATE INDEX IF NOT EXISTS idx_sale_items_sale ON sale_items(sale_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_product ON stock_movements(product_id);
CREATE INDEX IF NOT EXISTS idx_customers_store_name ON customers(store_id, name);
CREATE INDEX IF NOT EXISTS idx_mpesa_stk_created_by ON mpesa_stk_transactions(created_by, created_at DESC);
