ALTER TABLE hr_employees ADD COLUMN employee_number TEXT NOT NULL DEFAULT '';
ALTER TABLE hr_employees ADD COLUMN email TEXT NOT NULL DEFAULT '';
ALTER TABLE hr_employees ADD COLUMN phone TEXT NOT NULL DEFAULT '';
ALTER TABLE hr_employees ADD COLUMN employment_type TEXT NOT NULL DEFAULT 'full_time';
ALTER TABLE hr_employees ADD COLUMN hire_date TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_hr_employee_number ON hr_employees(employee_number) WHERE employee_number <> '';

ALTER TABLE payroll_runs ADD COLUMN allowances_cents INTEGER NOT NULL DEFAULT 0 CHECK (allowances_cents >= 0);
ALTER TABLE payroll_runs ADD COLUMN deductions_cents INTEGER NOT NULL DEFAULT 0 CHECK (deductions_cents >= 0);
ALTER TABLE payroll_runs ADD COLUMN payment_reference TEXT;
ALTER TABLE payroll_runs ADD COLUMN paid_at TIMESTAMP;
