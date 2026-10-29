import {
  BadgeDollarSign,
  Boxes,
  Building2,
  CalendarCheck,
  ChartNoAxesCombined,
  ClipboardCheck,
  Factory,
  FileText,
  HandCoins,
  HeartHandshake,
  Landmark,
  MapPinned,
  PackageSearch,
  PackageX,
  Truck,
  UserRoundCog,
  Users,
  Wallet,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import type { Role } from "@/types";

export interface ERPField {
  name: string;
  label: string;
  type?: "text" | "number" | "date" | "datetime-local" | "textarea" | "select";
  required?: boolean;
  options?: { value: string; label: string }[];
  defaultValue?: string;
}

export interface ERPModule {
  key: string;
  label: string;
  description: string;
  endpoint: string;
  icon: LucideIcon;
  roles: Role[];
  createRoles?: Role[];
  fields: ERPField[];
  columns: string[];
}

const managers: Role[] = ["admin", "manager"];
const financeRoles: Role[] = ["admin", "manager", "accountant"];

export const erpModules: ERPModule[] = [
  {
    key: "procurement", label: "Procurement & LPO", description: "Purchase orders, supplier accounts, requisitions and goods receiving.", endpoint: "/procurement", icon: Truck, roles: ["admin", "manager", "procurement"], fields: [], columns: [],
  },
  {
    key: "maintenance", label: "Maintenance", description: "Equipment register, preventive schedules, corrective work, parts and downtime.", endpoint: "/maintenance", icon: Wrench, roles: ["admin", "manager", "procurement"], fields: [], columns: [],
  },
  {
    key: "accounting", label: "Accounting", description: "Journal entries and posted financial records.", endpoint: "/accounting", icon: FileText, roles: financeRoles,
    fields: [
      { name: "reference", label: "Reference", required: true },
      { name: "entry_type", label: "Entry type", required: true, defaultValue: "journal" },
      { name: "amount_cents", label: "Amount (cents)", type: "number", required: true },
      { name: "description", label: "Description", type: "textarea", required: true },
      { name: "status", label: "Status", type: "select", defaultValue: "draft", options: ["draft", "posted", "reversed"].map((value) => ({ value, label: value })) },
    ], columns: ["reference", "entry_type", "amount_cents", "description", "status", "created_at"],
  },
  {
    key: "assets", label: "Asset Register", description: "Track company assets, ownership, locations and book values.", endpoint: "/assets", icon: PackageSearch, roles: managers,
    fields: [
      { name: "name", label: "Asset name", required: true }, { name: "category", label: "Category", defaultValue: "Equipment" },
      { name: "location", label: "Location" }, { name: "status", label: "Status", type: "select", defaultValue: "active", options: ["active", "maintenance", "retired"].map((value) => ({ value, label: value })) },
      { name: "condition", label: "Asset condition", type: "select", defaultValue: "good", options: ["new", "good", "fair", "poor", "damaged"].map((value) => ({ value, label: value })) },
      { name: "remarks", label: "Condition remarks", type: "textarea" },
      { name: "value_cents", label: "Value (cents)", type: "number" }, { name: "assigned_to", label: "Assigned to" },
    ], columns: ["name", "category", "location", "status", "condition", "remarks", "value_cents", "assigned_to"],
  },
  {
    key: "attendance", label: "Attendance", description: "Review employee attendance and daily work status.", endpoint: "/attendance", icon: CalendarCheck, roles: managers,
    fields: [
      { name: "employee", label: "Employee", required: true }, { name: "date", label: "Work date", type: "date", required: true },
      { name: "status", label: "Status", type: "select", defaultValue: "present", options: ["present", "late", "absent", "leave"].map((value) => ({ value, label: value })) },
    ], columns: ["employee", "date", "check_in", "check_out", "status"],
  },
  {
    key: "branches", label: "Branches", description: "Manage operating locations and branch ownership.", endpoint: "/branches", icon: MapPinned, roles: managers,
    fields: [{ name: "name", label: "Branch name", required: true }, { name: "location", label: "Location" }, { name: "manager", label: "Branch manager" }],
    columns: ["name", "location", "manager", "created_at"],
  },
  {
    key: "budgeting", label: "Budgets", description: "Set budget allocations by category and period.", endpoint: "/budgets", icon: BadgeDollarSign, roles: financeRoles,
    fields: [
      { name: "name", label: "Budget name", required: true }, { name: "category", label: "Category", defaultValue: "operations" },
      { name: "allocated_cents", label: "Allocation (cents)", type: "number", required: true }, { name: "period", label: "Period", required: true },
    ], columns: ["name", "category", "allocated_cents", "spent_cents", "variance_cents", "period"],
  },
  {
    key: "crm", label: "CRM Leads", description: "Track sales leads, qualification stage and opportunity value.", endpoint: "/crm", icon: HeartHandshake, roles: managers,
    fields: [
      { name: "name", label: "Lead name", required: true }, { name: "company", label: "Company" }, { name: "phone", label: "Phone" }, { name: "email", label: "Email", type: "text" },
      { name: "stage", label: "Stage", type: "select", defaultValue: "new", options: ["new", "contacted", "qualified", "won", "lost"].map((value) => ({ value, label: value })) },
      { name: "value_cents", label: "Opportunity value (cents)", type: "number" },
    ], columns: ["name", "company", "phone", "email", "stage", "value_cents"],
  },
  {
    key: "expenses", label: "Expenses", description: "Register recurring and one-off operating expenses by category and approval status.", endpoint: "/expenses", icon: HandCoins, roles: financeRoles,
    fields: [
      { name: "category", label: "Category", required: true, type: "select", defaultValue: "salaries", options: ["salaries", "power", "water", "machinery_maintenance", "packaging", "other"].map((value) => ({ value, label: value.replace(/_/g, " ") })) },
      { name: "vendor", label: "Vendor / payee", required: true },
      { name: "amount_cents", label: "Amount (cents)", type: "number", required: true },
      { name: "frequency", label: "Frequency", type: "select", defaultValue: "recurrent", options: ["recurrent", "one_off"].map((value) => ({ value, label: value === "recurrent" ? "Recurrent" : "One-off" })) },
      { name: "status", label: "Status", type: "select", defaultValue: "pending", options: ["pending", "approved", "paid"].map((value) => ({ value, label: value })) },
      { name: "notes", label: "Notes", type: "textarea" },
    ], columns: ["category", "vendor", "amount_cents", "frequency", "status", "notes", "created_at"],
  },
  {
    key: "finance", label: "Finance", description: "Record period revenue, expenses and calculated profit summaries.", endpoint: "/finance", icon: Landmark, roles: financeRoles,
    fields: [
      { name: "name", label: "Summary name", required: true }, { name: "period", label: "Period", required: true },
      { name: "revenue_cents", label: "Revenue (cents)", type: "number" }, { name: "expense_cents", label: "Expenses (cents)", type: "number" },
    ], columns: ["name", "period", "revenue_cents", "expense_cents", "profit_cents"],
  },
  {
    key: "hr", label: "HR & Employees", description: "Maintain employee records, roles, departments and status.", endpoint: "/hr", icon: UserRoundCog, roles: managers,
    fields: [
      { name: "employee_number", label: "Employee number", required: true }, { name: "name", label: "Employee name", required: true },
      { name: "email", label: "Email" }, { name: "phone", label: "Phone" }, { name: "role", label: "Job title", required: true },
      { name: "department", label: "Department" },
      { name: "employment_type", label: "Employment type", type: "select", defaultValue: "full_time", options: ["full_time", "part_time", "contract"].map((value) => ({ value, label: value })) },
      { name: "hire_date", label: "Hire date", type: "date" },
    ], columns: ["employee_number", "name", "email", "phone", "role", "department", "employment_type", "hire_date", "status"],
  },
  {
    key: "inventory", label: "Inventory Items", description: "Track non-catalogue stock, storage location and reorder thresholds.", endpoint: "/inventory", icon: Boxes, roles: ["admin", "manager", "storekeeper"],
    fields: [
      { name: "name", label: "Item name", required: true }, { name: "sku", label: "SKU", required: true }, { name: "location", label: "Location" },
      { name: "qty_on_hand", label: "Quantity on hand", type: "number" }, { name: "reorder_level", label: "Reorder level", type: "number" },
      { name: "status", label: "Status", type: "select", defaultValue: "active", options: ["active", "low_stock", "inactive"].map((value) => ({ value, label: value })) },
    ], columns: ["name", "sku", "location", "qty_on_hand", "reorder_level", "status"],
  },
  {
    key: "loyalty", label: "Loyalty Programs", description: "Configure customer loyalty programs and earning rates.", endpoint: "/loyalty", icon: Users, roles: managers,
    fields: [
      { name: "name", label: "Program name", required: true }, { name: "type", label: "Program type", defaultValue: "points" },
      { name: "points_rate", label: "Points rate", type: "number" },
      { name: "status", label: "Status", type: "select", defaultValue: "active", options: ["active", "paused", "archived"].map((value) => ({ value, label: value })) },
    ], columns: ["name", "type", "points_rate", "status", "created_at"],
  },
  {
    key: "manufacturing", label: "Manufacturing", description: "Plan production runs, output quantities, packaging configuration and material consumption.", endpoint: "/manufacturing", icon: Factory, roles: managers,
    fields: [
      { name: "name", label: "Run name", required: true }, { name: "batch", label: "Batch reference" },
      { name: "status", label: "Status", type: "select", defaultValue: "planned", options: ["planned", "running", "complete", "paused"].map((value) => ({ value, label: value })) },
      { name: "output_qty", label: "Output quantity", type: "number" },
      { name: "packaging_method", label: "Packaging method", defaultValue: "pouch" },
      { name: "packaging_material", label: "Packaging material", defaultValue: "film" },
      { name: "packaging_units_per_batch", label: "Units per batch", type: "number" },
      { name: "material_qty_per_unit", label: "Packaging material per unit", type: "number" },
      { name: "packaging_cost_cents", label: "Packaging cost (cents)", type: "number" },
      { name: "quality_check_required", label: "Quality check required", type: "select", defaultValue: "yes", options: ["yes", "no"].map((value) => ({ value, label: value })) },
    ], columns: ["name", "batch", "status", "output_qty", "packaging_method", "packaging_material", "packaging_units_per_batch", "packaging_cost_cents"],
  },
  {
    key: "organizations", label: "Organizations", description: "Manage organization entities and operating locations.", endpoint: "/organizations", icon: Building2, roles: managers,
    fields: [{ name: "name", label: "Organization name", required: true }, { name: "type", label: "Organization type", defaultValue: "business" }, { name: "location", label: "Location" }],
    columns: ["name", "type", "location", "created_at"],
  },
  {
    key: "payroll", label: "Payroll", description: "Record employee payroll runs by period and payment status.", endpoint: "/payroll", icon: Wallet, roles: managers,
    fields: [
      { name: "period", label: "Pay period", required: true }, { name: "employee", label: "Employee", required: true },
      { name: "gross_cents", label: "Gross pay (cents)", type: "number", required: true },
      { name: "allowances_cents", label: "Allowances (cents)", type: "number" },
      { name: "deductions_cents", label: "Deductions (cents)", type: "number" },
    ], columns: ["period", "employee", "gross_cents", "allowances_cents", "deductions_cents", "net_cents", "status", "payment_reference", "paid_at"],
  },
  {
    key: "projects", label: "Projects", description: "Coordinate project owners, delivery dates and budgets.", endpoint: "/projects", icon: ChartNoAxesCombined, roles: managers,
    fields: [
      { name: "name", label: "Project name", required: true }, { name: "owner", label: "Owner" },
      { name: "status", label: "Status", type: "select", defaultValue: "planned", options: ["planned", "active", "on_hold", "complete", "cancelled"].map((value) => ({ value, label: value })) },
      { name: "budget_cents", label: "Budget (cents)", type: "number" }, { name: "start_date", label: "Start date", type: "date" }, { name: "due_date", label: "Due date", type: "date" },
    ], columns: ["name", "owner", "status", "budget_cents", "start_date", "due_date"],
  },
  {
    key: "quality", label: "Quality Inspections", description: "Review pending receipts and record quality decisions before stock release.", endpoint: "/quality", icon: ClipboardCheck, roles: ["admin", "manager", "storekeeper", "accountant", "procurement", "quality_control_officer"], createRoles: ["admin", "quality_control_officer"],
    fields: [
      { name: "reference", label: "LPO number", required: true }, { name: "item_name", label: "Item / product", required: true }, { name: "product_id", label: "Product ID", required: true },
      { name: "quantity_inspected", label: "Quantity inspected", type: "number", required: true },
      { name: "status", label: "Status", type: "select", defaultValue: "pending", options: ["pending", "passed", "failed", "rework"].map((value) => ({ value, label: value })) },
      { name: "findings", label: "Findings", type: "textarea" },
    ], columns: ["reference", "item_name", "product_id", "quantity_inspected", "quantity_released", "inspector", "status", "findings", "inspected_at"],
  },
  {
    key: "write-offs", label: "Write-offs & Stock Losses", description: "Track expired goods, quality rejects and other stock removals with approval and notification controls.", endpoint: "/write-offs", icon: PackageX, roles: ["admin", "manager", "accountant", "storekeeper"],
    fields: [
      { name: "product_name", label: "Product", required: true }, { name: "quantity", label: "Quantity", type: "number", required: true },
      { name: "reason", label: "Reason", type: "select", required: true, defaultValue: "expired", options: ["expired", "quality_failure", "damaged", "other"].map((value) => ({ value, label: value.replace(/_/g, " ") })) },
      { name: "status", label: "Approval status", type: "select", defaultValue: "pending", options: ["pending", "approved", "rejected"].map((value) => ({ value, label: value })) },
      { name: "notes", label: "Details", type: "textarea" },
      { name: "notified_roles", label: "Notify roles", defaultValue: "manager,accountant,admin" },
    ], columns: ["product_name", "quantity", "reason", "status", "notified_roles", "created_at"],
  },
  {
    key: "supply-chain", label: "Supply Chain", description: "Monitor supplier orders from planning through receipt.", endpoint: "/supply-chain", icon: Truck, roles: ["admin", "manager", "procurement"],
    fields: [
      { name: "reference", label: "Order reference", required: true }, { name: "supplier", label: "Supplier", required: true },
      { name: "status", label: "Status", type: "select", defaultValue: "planned", options: ["planned", "ordered", "in_transit", "received", "delayed", "cancelled"].map((value) => ({ value, label: value })) },
      { name: "expected_at", label: "Expected date", type: "date" }, { name: "notes", label: "Notes", type: "textarea" },
    ], columns: ["reference", "supplier", "status", "expected_at", "notes", "created_at"],
  },
  {
    key: "warehouses", label: "Warehouses", description: "Manage warehouse locations, capacity and operational status.", endpoint: "/warehouses", icon: Boxes, roles: ["admin", "manager", "storekeeper"],
    fields: [
      { name: "name", label: "Warehouse name", required: true }, { name: "location", label: "Location" }, { name: "capacity_units", label: "Capacity (units)", type: "number" },
      { name: "status", label: "Status", type: "select", defaultValue: "active", options: ["active", "inactive", "maintenance"].map((value) => ({ value, label: value })) },
    ], columns: ["name", "location", "capacity_units", "status", "created_at"],
  },
];

export function getERPModule(key: string | undefined): ERPModule | undefined {
  return erpModules.find((module) => module.key === key);
}
