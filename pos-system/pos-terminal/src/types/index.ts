export type Role = "admin" | "manager";

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  category_id: string | null;
  price_cents: number;
  cost_cents: number;
  stock_qty: number;
  reorder_level: number;
  active: boolean;
}

export interface CartLine {
  product: Product;
  quantity: number;
}

export interface Sale {
  id: string;
  receipt_no: string;
  cashier_id: string;
  subtotal_cents: number;
  discount_cents: number;
  tax_cents: number;
  total_cents: number;
  payment_method: "cash" | "card" | "mpesa" | "other";
  amount_tendered_cents?: number;
  change_cents?: number;
  status: "completed" | "voided" | "refunded";
  printed: boolean;
  created_at: string;
}
