export type Role = "admin" | "manager" | "cashier" | "procurement" | "storekeeper" | "quality_control_officer" | "accountant";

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

export type QualityStatus = "pending" | "passed" | "failed" | "rework";
export type WriteOffReason = "expired" | "quality_failure" | "damaged" | "other";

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
  batch_number?: string;
  expiry_date?: string;
  quality_status?: QualityStatus;
  supplier_id?: string | null;
  supplier_name?: string;
  pending_inspection_qty?: number;
  inspection_reference?: string;
  packaging_method?: string;
  packaging_material?: string;
  packaging_units_per_batch?: number;
  packaging_material_qty?: number;
}

export interface WriteOffRecord {
  id: string;
  product_id: string;
  product_name: string;
  quantity: number;
  reason: WriteOffReason;
  notes?: string;
  status: "pending" | "approved" | "rejected";
  requested_by: string;
  notified_roles: string[];
  created_at: string;
}

export interface ExpenseEntry {
  id: string;
  category: "salaries" | "power" | "water" | "machinery_maintenance" | "packaging" | "other";
  vendor?: string;
  amount_cents: number;
  frequency: "recurrent" | "one_off";
  notes?: string;
  status: "pending" | "approved" | "paid";
  created_at: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  email?: string;
  loyalty_points: number;
  credit_limit_cents: number;
  balance_cents: number;
  vip_level?: "regular" | "silver" | "gold" | "vip";
}

export interface CartLine {
  product: Product;
  quantity: number;
  discount_cents?: number;
  notes?: string;
}

export type PaymentMethod = "cash" | "card" | "mpesa" | "other" | "credit";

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
  unit: string;
  unit_price_cents: number;
  quantity: number;
  line_total_cents: number;
}

export interface Sale {
  id: string;
  receipt_no: string;
  local_transaction_id?: string;
  device_id?: string;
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
  sync_status?: "PENDING" | "SYNCING" | "SYNCED" | "CONFLICT" | "FAILED";
  printed: boolean;
  created_at: string;
  items?: SaleItem[];
  payments?: PaymentItem[];
  customer_id?: string;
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

// ----------------------------------------------------------------------------
// GOODS RECEIVED NOTE (GRN)
// ----------------------------------------------------------------------------
export type GRNStatus = "DRAFT" | "PENDING_SYNC" | "PENDING_INSPECTION" | "SYNCED" | "REJECTED";

export interface GRNItem {
  id: string;
  product_id: string;
  product_name: string;
  unit: string;
  expected_qty: number;
  received_qty: number;
  damaged_qty: number;
  rejected_qty: number;
  free_qty: number;
  quality_released_qty?: number;
  unit_cost_cents: number;
  batch_number?: string;
  expiry_date?: string;
  line_total_cents: number;
}

export interface GoodsReceivedNote {
  id: string;
  grn_number: string;
  local_transaction_id: string;
  idempotency_key: string;
  device_id: string;
  supplier_id: string;
  supplier_name: string;
  po_number?: string;
  delivery_note_no?: string;
  supplier_invoice_no?: string;
  warehouse_location: string;
  receiving_date: string;
  freight_cents: number;
  other_costs_cents: number;
  total_value_cents: number;
  status: GRNStatus;
  notes?: string;
  received_by: string;
  received_by_name: string;
  created_at: string;
  synced_at?: string;
  items: GRNItem[];
}

export interface NewGRNSupplier {
  name: string;
  contact?: string;
  payment_terms?: string;
  lead_time_days: number;
}

export interface NewGRNProduct {
  name: string;
  sku: string;
  unit: string;
  price_cents: number;
  reorder_level: number;
}

export interface CreateGRNItem {
  product_id?: string;
  product?: NewGRNProduct;
  expected_qty: number;
  received_qty: number;
  damaged_qty: number;
  rejected_qty: number;
  free_qty: number;
  unit_cost_cents: number;
  batch_number?: string;
  expiry_date?: string;
}

export interface CreateGoodsReceivedNote {
  idempotency_key: string;
  device_id: string;
  lpo_id?: string;
  supplier_id?: string;
  supplier?: NewGRNSupplier;
  po_number?: string;
  delivery_note_no?: string;
  supplier_invoice_no?: string;
  warehouse_location: string;
  freight_cents: number;
  notes?: string;
  items: CreateGRNItem[];
}

// ----------------------------------------------------------------------------
// TILL & CASH REGISTER MANAGEMENT
// ----------------------------------------------------------------------------
export interface CashMovement {
  id: string;
  type: "OPENING_FLOAT" | "CASH_IN" | "CASH_OUT" | "PETTY_CASH" | "CASH_DROP";
  amount_cents: number;
  reason: string;
  created_at: string;
  created_by: string;
}

export interface TillSession {
  id: string;
  terminal_id: string;
  device_id: string;
  cashier_id: string;
  cashier_name: string;
  status: "OPEN" | "CLOSED";
  opened_at: string;
  closed_at?: string;
  opening_float_cents: number;
  cash_sales_cents: number;
  cash_refunds_cents: number;
  cash_in_cents: number;
  cash_out_cents: number;
  expected_cash_cents: number;
  counted_cash_cents?: number;
  variance_cents?: number;
  notes?: string;
  movements: CashMovement[];
}

// ----------------------------------------------------------------------------
// OFFLINE QUEUE & SYNC
// ----------------------------------------------------------------------------
export type SyncOperationType = "SALE" | "GRN" | "RETURN" | "STOCK_ADJUST" | "TILL_MOVE" | "LPO_CREATE" | "LPO_SEND" | "LPO_RECEIVE" | "QUALITY_INSPECTION";

export interface SyncQueueItem {
  operation_id: string;
  sequence?: number;
  device_id: string;
  entity_type: SyncOperationType;
  entity_id: string;
  idempotency_key: string;
  payload: any;
  created_at: string;
  attempts: number;
  status: "PENDING" | "UPLOADING" | "SYNCED" | "CONFLICT" | "FAILED";
  last_error?: string;
  synced_at?: string;
}

export interface StockValuationRow {
  category_name: string;
  warehouse_name: string;
  valuation_cents: number;
  total_quantity: number;
}

export interface StockMovementRow {
  id: string;
  product_id: string;
  product_name: string;
  category_name: string;
  warehouse_name: string;
  movement_type: string;
  change_qty: number;
  reason: string;
  reference_type?: string;
  reference_id?: string;
  created_at: string;
}

export interface ReorderSuggestionRow {
  product_id: string;
  sku: string;
  product_name: string;
  category_name: string;
  stock_on_hand: number;
  reorder_level: number;
  suggested_order_qty: number;
  avg_daily_sales: number;
  lead_time_days: number;
}

export interface PurchaseRequisitionItem {
  id?: string;
  pr_id?: string;
  product_id: string;
  product_name: string;
  quantity_requested: number;
  estimated_unit_cost: number;
}

export interface PurchaseRequisition {
  id: string;
  requested_by: string;
  requested_by_name: string;
  store_id: string;
  store_name: string;
  status: "draft" | "pending_approval" | "approved" | "converted_to_lpo" | "rejected";
  notes?: string;
  created_at: string;
  items: PurchaseRequisitionItem[];
}

export interface LPOItem {
  id?: string;
  lpo_id?: string;
  product_id?: string;
  product_name: string;
  unit: string;
  quantity_ordered: number;
  quantity_received: number;
  unit_cost: number;
  line_total: number;
}

export interface LocalPurchaseOrder {
  id: string;
  pr_id?: string;
  supplier_id: string;
  supplier_name: string;
  status: "draft" | "sent" | "partially_received" | "received" | "cancelled";
  expected_date?: string;
  total_amount: number;
  created_by: string;
  created_by_name: string;
  lpo_number: string;
  created_at: string;
  items: LPOItem[];
}
