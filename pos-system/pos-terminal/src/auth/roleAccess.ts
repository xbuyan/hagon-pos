import { Role } from "@/types";

export const ROLE_HOME_PATH: Record<Role, string> = {
  admin: "/dashboard",
  manager: "/dashboard",
  cashier: "/pos",
  procurement: "/procurement",
  storekeeper: "/stock",
  quality_control_officer: "/erp/quality",
  accountant: "/dashboard",
};

export const ROUTE_ALLOWED_ROLES: Record<string, Role[]> = {
  "/pos": ["admin", "manager", "cashier"],
  "/dashboard": ["admin", "manager", "accountant"],
  "/erp": ["admin", "manager", "procurement", "storekeeper", "quality_control_officer", "accountant"],
  "/invoices": ["admin", "manager", "cashier"],
  "/stock": ["admin", "manager", "storekeeper", "quality_control_officer", "accountant"],
  "/grn": ["admin", "manager", "storekeeper"],
  "/register": ["admin", "manager", "cashier"],
  "/customers": ["admin", "manager", "cashier"],
  "/reconciliation": ["admin", "manager", "accountant"],
  "/procurement": ["admin", "manager", "procurement"],
  "/reports": ["admin", "manager", "accountant"],
  "/fraud-anomalies": ["admin"],
  "/managers": ["admin"],
};

export function canAccessRoute(role: Role, path: string): boolean {
  return ROUTE_ALLOWED_ROLES[path]?.includes(role) ?? false;
}
