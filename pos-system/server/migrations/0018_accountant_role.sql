INSERT OR IGNORE INTO roles (name, description)
VALUES ('accountant', 'Accountant responsible for financial records, budgets, expenses, and reporting');

INSERT OR IGNORE INTO permissions (name, description) VALUES
    ('accounting:view', 'View accounting entries and financial records'),
    ('accounting:manage', 'Create and manage accounting entries, budgets, and expenses');

INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r CROSS JOIN permissions p
WHERE r.name = 'accountant'
  AND p.name IN ('accounting:view', 'accounting:manage');
