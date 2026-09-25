export type Role = "admin" | "manager" | "cashier" | "procurement" | "storekeeper";

export interface RoleInfo {
  id: string;
  name: Role;
  description?: string;
}

export interface Store {
  id: string;
  name: string;
  location?: string;
  created_at?: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  role_id?: string;
  role_name?: string;
  store_id?: string;
  store_name?: string;
  active: boolean;
  created_at?: string;
}

export interface Category {
  id: string;
  name: string;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  category_id: string | null;
  category_name?: string;
  price_cents: number;
  cost_cents: number;
  stock_qty: number;
  reorder_level: number;
  barcode?: string | null;
  unit?: string;
  active: boolean;
}

export interface CartLine {
  product: Product;
  quantity: number;
  discount_cents?: number;
}

export type PaymentMethod = "cash" | "card" | "mpesa" | "other";

export interface PaymentItem {
  id?: string;
  method: PaymentMethod;
  amount_cents: number;
  reference?: string;
}

export interface SaleItem {
  id: string;
  sale_id: string;
  product_id: string;
  product_name: string;
  unit_price_cents: number;
  quantity: number;
  line_total_cents: number;
}

export interface Sale {
  id: string;
  receipt_no: string;
  store_id?: string;
  store_name?: string;
  cashier_id: string;
  cashier_name?: string;
  subtotal_cents: number;
  discount_cents: number;
  tax_cents: number;
  total_cents: number;
  payment_method: PaymentMethod;
  amount_tendered_cents?: number;
  change_cents?: number;
  status: "completed" | "voided" | "refunded";
  printed: boolean;
  created_at: string;
  items?: SaleItem[];
  payments?: PaymentItem[];
  customer_name?: string;
  customer_phone?: string;
  notes?: string;
}

export interface SaleReturnItem {
  id?: string;
  return_id?: string;
  product_id: string;
  product_name?: string;
  quantity: number;
  refund_amount_cents: number;
}

export interface SaleReturn {
  id: string;
  sale_id: string;
  receipt_no?: string;
  returned_by: string;
  returned_by_name?: string;
  reason: string;
  created_at: string;
  items: SaleReturnItem[];
}

export interface Supplier {
  id: string;
  name: string;
  contact: string;
  payment_terms: string;
  lead_time_days: number;
  created_at?: string;
}

export interface PurchaseRequisitionItem {
  id?: string;
  product_id: string;
  product_name?: string;
  quantity_requested: number;
  estimated_unit_cost: number;
}

export interface PurchaseRequisition {
  id: string;
  requested_by: string;
  requested_by_name?: string;
  store_id: string;
  store_name?: string;
  status: "draft" | "pending_approval" | "approved" | "converted_to_lpo" | "rejected";
  notes?: string;
  created_at: string;
  items: PurchaseRequisitionItem[];
}

export interface LPOItem {
  id?: string;
  lpo_id?: string;
  product_id: string;
  product_name?: string;
  quantity_ordered: number;
  quantity_received: number;
  unit_cost: number;
  line_total: number;
}

export interface LocalPurchaseOrder {
  id: string;
  pr_id?: string;
  supplier_id: string;
  supplier_name?: string;
  status: "draft" | "sent" | "partially_received" | "received" | "cancelled";
  expected_date?: string;
  total_amount: number;
  created_by: string;
  created_by_name?: string;
  lpo_number: string;
  created_at: string;
  items: LPOItem[];
}

export interface StockValuationRow {
  category_name: string;
  warehouse_name: string;
  valuation_cents: number;
  total_quantity: number;
}

export interface StockTurnoverRow {
  category_name: string;
  cogs_total: number;
  avg_inventory_total: number;
  turnover_ratio: number;
}

export interface SlowMovingProduct {
  id: string;
  sku: string;
  name: string;
  stock_qty: number;
  last_sold_at?: string;
  days_since_sold?: number;
}

export interface ReorderSuggestion {
  id: string;
  sku: string;
  name: string;
  stock_qty: number;
  reorder_level: number;
  suggested_order_qty: number;
  cost_cents: number;
}

export interface SalesAnalysisSummary {
  total_revenue_cents: number;
  total_transactions: number;
  average_basket_cents: number;
  payment_breakdown: {
    cash_cents: number;
    card_cents: number;
    mpesa_cents: number;
    other_cents: number;
  };
}
