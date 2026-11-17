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