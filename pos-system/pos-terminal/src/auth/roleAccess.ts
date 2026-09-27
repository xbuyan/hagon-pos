import { Role } from "@/types";

export const ROLE_HOME_PATH: Record<Role, string> = {
  admin: "/dashboard",
  manager: "/dashboard",
  cashier: "/pos",
  procurement: "/procurement",
  storekeeper: "/stock",
};

export const ROUTE_ALLOWED_ROLES: Record<string, Role[]> = {
  "/pos": ["admin", "manager", "cashier"],
  "/dashboard": ["admin", "manager"],
  "/invoices": ["admin", "manager", "cashier"],
  "/stock": ["admin", "manager", "storekeeper"],
  "/grn": ["admin", "manager", "storekeeper"],
  "/register": ["admin", "manager", "cashier"],
  "/customers": ["admin", "manager", "cashier"],
  "/reconciliation": ["admin", "manager"],
  "/procurement": ["admin", "manager", "procurement"],
  "/reports": ["admin", "manager"],
  "/managers": ["admin"],
};

export function canAccessRoute(role: Role, path: string): boolean {
  return ROUTE_ALLOWED_ROLES[path]?.includes(role) ?? false;
}
