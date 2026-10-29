import { api } from "./client";
import { isAxiosError } from "axios";
import { OfflineEngine } from "./offlineEngine";
import {
  Category,
  CreateGoodsReceivedNote,
  Customer,
  GoodsReceivedNote,
  LocalPurchaseOrder,
  Product,
  PurchaseRequisition,
  ReorderSuggestionRow,
  RoleInfo,
  Sale,
  StockMovementRow,
  StockValuationRow,
  Store,
  Supplier,
  User,
} from "@/types";
// Local storage keys
const K_PRODUCTS = "hagon_v2_products";
const K_CATEGORIES = "hagon_v2_categories";
const K_SALES = "hagon_v2_sales";
const K_USERS = "hagon_v2_users";
const K_STORES = "hagon_v2_stores";
const K_CUSTOMERS = "hagon_v2_customers";
const K_SUPPLIERS = "hagon_v2_suppliers";
const K_REQS = "hagon_v2_requisitions";
const K_LPOS = "hagon_v2_lpos";
const K_QUALITY = "hagon_v2_quality_inspections";

export interface QualityPendingItem {
  reference: string;
  source_type: "GRN" | "RETURN";
  product_id: string;
  item_name: string;
  quantity: number;
  unit: string;
  details: string;
}

export interface CreateQualityInspectionInput {
  reference: string;
  item_name: string;
  product_id: string;
  quantity_inspected: number;
  status: "pending" | "passed" | "failed" | "rework";
  findings?: string;
}

export type CreateLPOInput = {
  pr_id?: string;
  idempotency_key?: string;
  device_id?: string;
  supplier_id?: string;
  supplier?: Pick<Supplier, "name" | "contact" | "payment_terms" | "lead_time_days">;
  expected_date: string;
  items: {
    product_id?: string;
    product_name: string;
    unit?: string;
    quantity_ordered: number;
    unit_cost: number;
  }[];
};

function isNetworkUnavailable(error: unknown): boolean {
  if (isAxiosError(error)) return !error.response;
  return typeof navigator !== "undefined" && !navigator.onLine;
}

function getCachedUser(): Partial<User> {
  try {
    return JSON.parse(localStorage.getItem("pos_user") || "{}") as Partial<User>;
  } catch {
    return {};
  }
}

function getLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) {
      return (Array.isArray(fallback) ? [] : fallback) as T;
    }
    return JSON.parse(raw) as T;
  } catch {
    return (Array.isArray(fallback) ? [] : fallback) as T;
  }
}

function setLocal<T>(key: string, val: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch (e) {
    console.error("Local storage error:", e);
  }
}

function validateStockAddition(product: { name: string; quality_status?: string }, changeQty: number): void {
  if (changeQty <= 0) return;
  if ((product.quality_status ?? "passed") !== "passed") {
    throw new Error(`Stock for ${product.name} cannot be added until quality inspection passes. Current status: ${product.quality_status ?? "pending"}.`);
  }
}

// Service implementation
export const DataService = {
  // Check backend health
  async checkHealth(): Promise<boolean> {
    try {
      const res = await api.get("/health", { timeout: 2500 });
      return res.status === 200;
    } catch {
      return false;
    }
  },

  // --------------------------------------------------------------------------
  // PRODUCTS
  // --------------------------------------------------------------------------
  async getProducts(all = true): Promise<Product[]> {
    try {
      const res = await api.get<Product[]>("/products", {
        params: { all: all ? "true" : undefined },
        timeout: 3500,
      });
      // Save cache
      setLocal(K_PRODUCTS, res.data);
      return res.data;
    } catch {
      const local = getLocal<Product[]>(K_PRODUCTS, []);
      return all ? local : local.filter((p) => p.active);
    }
  },

  async createProduct(p: Omit<Product, "id">): Promise<Product> {
    const sanitizedProduct = { ...p, quality_status: p.quality_status ?? "pending" };
    const res = await api.post<{ id: string }>("/products", sanitizedProduct);
    const created: Product = { ...sanitizedProduct, id: res.data.id };
    const local = getLocal<Product[]>(K_PRODUCTS, []);
    setLocal(K_PRODUCTS, [created, ...local]);
    return created;
  },

  async updateProduct(id: string, p: Partial<Product>): Promise<void> {
    await api.put(`/products/${id}`, p);
    const local = getLocal<Product[]>(K_PRODUCTS, []);
    const updated = local.map((item) =>
      item.id === id ? { ...item, ...p } : item
    );
    setLocal(K_PRODUCTS, updated);
  },

  async deactivateProduct(id: string): Promise<void> {
    await api.delete(`/products/${id}`);
    const local = getLocal<Product[]>(K_PRODUCTS, []);
    const updated = local.map((item) =>
      item.id === id ? { ...item, active: false } : item
    );
    setLocal(K_PRODUCTS, updated);
  },

  async adjustStock(
    productId: string,
    changeQty: number,
    reason: "restock" | "adjustment",
    warehouseId?: string
  ): Promise<void> {
    const local = getLocal<Product[]>(K_PRODUCTS, []);
    const product = local.find((item) => item.id === productId);
    if (!product) {
      throw new Error("Product not found.");
    }
    if (changeQty > 0) {
      validateStockAddition(product, changeQty);
    }

    await api.patch(`/products/${productId}/stock`, {
      change_qty: changeQty,
      reason,
      warehouse_id: warehouseId,
    });

    const updated = local.map((item) => {
      if (item.id === productId) {
        const newQty = Math.max(0, item.stock_qty + changeQty);
        return { ...item, stock_qty: newQty };
      }
      return item;
    });
    setLocal(K_PRODUCTS, updated);
  },

  // --------------------------------------------------------------------------
  // CATEGORIES
  // --------------------------------------------------------------------------
  async getCategories(): Promise<Category[]> {
    try {
      const res = await api.get<Category[]>("/categories", { timeout: 3500 });
      setLocal(K_CATEGORIES, res.data);
      return res.data;
    } catch {
      return getLocal<Category[]>(K_CATEGORIES, []);
    }
  },

  async createCategory(name: string): Promise<Category> {
    const res = await api.post<{ id: string }>("/categories", { name });
    const created: Category = { id: res.data.id, name };
    const local = getLocal<Category[]>(K_CATEGORIES, []);
    setLocal(K_CATEGORIES, [...local, created]);
    return created;
  },

  async getCustomers(): Promise<Customer[]> {
    try {
      const res = await api.get<Customer[]>("/customers", { timeout: 3500 });
      setLocal(K_CUSTOMERS, res.data);
      return res.data;
    } catch {
      return getLocal<Customer[]>(K_CUSTOMERS, []);
    }
  },

  async createCustomer(data: {
    name: string;
    phone: string;
    email?: string;
    credit_limit_cents: number;
  }): Promise<Customer> {
    const res = await api.post<Customer>("/customers", data);
    const local = getLocal<Customer[]>(K_CUSTOMERS, []);
    setLocal(K_CUSTOMERS, [res.data, ...local]);
    return res.data;
  },

  // --------------------------------------------------------------------------
  // SALES & INVOICES
  // --------------------------------------------------------------------------
  async getSales(from?: string, to?: string): Promise<Sale[]> {
    try {
      const params: Record<string, string> = {};
      if (from) params.from = from;
      if (to) params.to = to;
      const res = await api.get<Sale[]>("/sales", { params, timeout: 3500 });
      const localPending = getLocal<Sale[]>(K_SALES, []).filter((sale) => sale.sync_status === "PENDING" || sale.sync_status === "FAILED" || sale.sync_status === "CONFLICT");
      const serverTransactions = new Set(res.data.map((sale) => sale.local_transaction_id).filter(Boolean));
      const merged = [
        ...localPending.filter((sale) => !sale.local_transaction_id || !serverTransactions.has(sale.local_transaction_id)),
        ...res.data,
      ];
      setLocal(K_SALES, merged);
      return merged;
    } catch {
      let sales = getLocal<Sale[]>(K_SALES, []);
      if (from) {
        const fromDate = new Date(from).getTime();
        sales = sales.filter((s) => new Date(s.created_at).getTime() >= fromDate);
      }
      if (to) {
        const toDate = new Date(to).getTime() + 86400000;
        sales = sales.filter((s) => new Date(s.created_at).getTime() <= toDate);
      }
      return sales;
    }
  },

  async getSaleById(id: string): Promise<Sale | null> {
    try {
      const res = await api.get<Sale>(`/sales/${id}`);
      return res.data;
    } catch {
      const sales = getLocal<Sale[]>(K_SALES, []);
      return sales.find((s) => s.id === id) || null;
    }
  },

  async createSale(saleData: {
    items: { product_id: string; quantity: number; unit_price_cents?: number }[];
    payments: { method: string; amount_cents: number; reference?: string }[];
    terminal_id?: string;
    amount_tendered_cents?: number;
    discount_cents?: number;
    tax_cents?: number;
    customer_name?: string;
    customer_phone?: string;
    notes?: string;
  }): Promise<Sale> {
    const localTransactionID = OfflineEngine.generateIdempotencyKey("SALE");
    const offlineReceiptNo = `OFF-${localTransactionID.slice(-8)}`;
    const payload = {
      ...saleData,
      local_transaction_id: localTransactionID,
      device_id: OfflineEngine.getDeviceId(),
      offline_receipt_no: offlineReceiptNo,
    };
    try {
      const res = await api.post<Sale>("/sales", payload);
      const created = res.data;
      const local = getLocal<Sale[]>(K_SALES, []);
      setLocal(K_SALES, [created, ...local]);
      return created;
    } catch (error) {
      if (!isNetworkUnavailable(error)) throw error;
      if (saleData.payments.some((payment) => payment.method === "mpesa")) {
        throw new Error("M-Pesa payments require an online confirmation and cannot be invoiced offline.");
      }

      const products = getLocal<Product[]>(K_PRODUCTS, []);
      const user = getCachedUser();
      const items = saleData.items.map((line, index) => {
        const product = products.find((candidate) => candidate.id === line.product_id && candidate.active);
        if (!product) throw new Error("This product is not available in the offline catalog.");
        if (line.quantity <= 0 || product.stock_qty < line.quantity) {
          throw new Error(`Insufficient cached stock for ${product.name}. Available: ${product.stock_qty} ${product.unit || "pcs"}.`);
        }
        const unitPrice = line.unit_price_cents ?? product.price_cents;
        return {
          id: `offline-line-${localTransactionID}-${index}`,
          sale_id: `offline-sale-${localTransactionID}`,
          product_id: product.id,
          product_name: product.name,
          unit: product.unit || "pcs",
          unit_price_cents: unitPrice,
          quantity: line.quantity,
          line_total_cents: unitPrice * line.quantity,
        };
      });
      const subtotal = items.reduce((sum, item) => sum + item.line_total_cents, 0);
      const discount = saleData.discount_cents ?? 0;
      if (discount < 0 || discount > subtotal) throw new Error("Discount must be within the offline invoice subtotal.");
      const total = subtotal - discount;
      const payments = saleData.payments.map((payment, index) => ({
        id: `offline-payment-${localTransactionID}-${index}`,
        method: payment.method as Sale["payment_method"],
        amount_cents: payment.amount_cents,
        reference: payment.reference,
      }));
      if (payments.reduce((sum, payment) => sum + payment.amount_cents, 0) < total) {
        throw new Error("Offline invoice payment is less than the amount due.");
      }
      const timestamp = new Date().toISOString();
      const sale: Sale = {
        id: `offline-sale-${localTransactionID}`,
        receipt_no: offlineReceiptNo,
        local_transaction_id: localTransactionID,
        device_id: OfflineEngine.getDeviceId(),
        store_id: user.store_id,
        store_name: user.store_name,
        cashier_id: user.id || "offline-user",
        cashier_name: user.name || "Offline cashier",
        subtotal_cents: subtotal,
        discount_cents: discount,
        tax_cents: saleData.tax_cents ?? 0,
        total_cents: total,
        payment_method: payments[0].method,
        amount_tendered_cents: saleData.amount_tendered_cents,
        change_cents: Math.max(0, (saleData.amount_tendered_cents ?? payments.reduce((sum, payment) => sum + payment.amount_cents, 0)) - total),
        status: "completed",
        sync_status: "PENDING",
        printed: false,
        created_at: timestamp,
        items,
        payments,
        customer_name: saleData.customer_name,
        customer_phone: saleData.customer_phone,
        notes: saleData.notes,
      };

      await OfflineEngine.enqueue("SALE", sale.id, payload, localTransactionID);
      const updatedProducts = products.map((product) => {
        const soldQuantity = items.filter((item) => item.product_id === product.id).reduce((sum, item) => sum + item.quantity, 0);
        return soldQuantity > 0 ? { ...product, stock_qty: Math.max(0, product.stock_qty - soldQuantity) } : product;
      });
      setLocal(K_PRODUCTS, updatedProducts);
      setLocal(K_SALES, [sale, ...getLocal<Sale[]>(K_SALES, [])]);
      return sale;
    }
  },

  async voidSale(id: string): Promise<void> {
    await api.post(`/sales/${id}/void`);
    const sales = getLocal<Sale[]>(K_SALES, []);
    const saleToVoid = sales.find((s) => s.id === id);
    const updated = sales.map((s) =>
      s.id === id ? { ...s, status: "voided" as const } : s
    );
    setLocal(K_SALES, updated);

    // restore stock if found in local
    if (saleToVoid?.items) {
      const products = getLocal<Product[]>(K_PRODUCTS, []);
      const updatedProducts = products.map((prod) => {
        const returnedItem = saleToVoid.items?.find((i) => i.product_id === prod.id);
        if (returnedItem) {
          return { ...prod, stock_qty: prod.stock_qty + returnedItem.quantity };
        }
        return prod;
      });
      setLocal(K_PRODUCTS, updatedProducts);
    }
  },

  async returnSale(id: string, payload: {
    items: { product_id: string; quantity: number }[];
    reason: string;
    refund_method: "cash" | "card" | "mpesa" | "other";
  }): Promise<{ status: string; return_id: string; refund_amount_cents: number; sale_status: string }> {
    const res = await api.post<{ status: string; return_id: string; refund_amount_cents: number; sale_status: string }>(`/sales/${id}/return`, payload);
    return res.data;
  },

  // --------------------------------------------------------------------------
  // USERS & STAFF
  // --------------------------------------------------------------------------
  async getUsers(): Promise<User[]> {
    const res = await api.get<User[]>("/users", { timeout: 3500 });
    setLocal(K_USERS, res.data);
    return res.data;
  },

  async createUser(userData: {
    name: string;
    email: string;
    password: string;
    role_id: string;
    store_id: string;
  }): Promise<User> {
    const res = await api.post<User>("/users", userData);
    const local = getLocal<User[]>(K_USERS, []);
    setLocal(K_USERS, [...local, res.data]);
    return res.data;
  },

  async toggleUserActive(id: string, currentActive: boolean): Promise<void> {
    await api.patch(`/users/${id}/active`, { active: !currentActive });
    const local = getLocal<User[]>(K_USERS, []);
    const updated = local.map((u) =>
      u.id === id ? { ...u, active: !currentActive } : u
    );
    setLocal(K_USERS, updated);
  },

  async getRoles(): Promise<RoleInfo[]> {
    const res = await api.get<RoleInfo[]>("/users/roles", { timeout: 3500 });
    return res.data;
  },

  async getStores(): Promise<Store[]> {
    const res = await api.get<Store[]>("/users/stores", { timeout: 3500 });
    setLocal(K_STORES, res.data);
    return res.data;
  },

  async createStore(name: string, location: string): Promise<Store> {
    const res = await api.post<Store>("/users/stores", { name, location });
    const local = getLocal<Store[]>(K_STORES, []);
    setLocal(K_STORES, [...local, res.data]);
    return res.data;
  },

  // --------------------------------------------------------------------------
  // SUPPLIERS & PROCUREMENT
  // --------------------------------------------------------------------------
  async getSuppliers(): Promise<Supplier[]> {
    try {
      const res = await api.get<Supplier[]>("/suppliers", { timeout: 3500 });
      setLocal(K_SUPPLIERS, res.data);
      return res.data;
    } catch {
      return getLocal<Supplier[]>(K_SUPPLIERS, []);
    }
  },

  async getGRNFormOptions(): Promise<{ suppliers: Supplier[]; products: Product[] }> {
    try {
      const [supplierResponse, productResponse] = await Promise.all([
        api.get<Supplier[]>("/suppliers", { timeout: 5000 }),
        api.get<Product[]>("/products", { params: { all: "true" }, timeout: 5000 }),
      ]);
      setLocal(K_SUPPLIERS, supplierResponse.data);
      setLocal(K_PRODUCTS, productResponse.data);
      return { suppliers: supplierResponse.data, products: productResponse.data };
    } catch {
      return { suppliers: getLocal<Supplier[]>(K_SUPPLIERS, []), products: getLocal<Product[]>(K_PRODUCTS, []) };
    }
  },

  async getGRNs(): Promise<GoodsReceivedNote[]> {
    try {
      const response = await api.get<GoodsReceivedNote[]>("/grns", { timeout: 8000 });
      const localPending = OfflineEngine.getGRNs().filter((grn) => grn.status === "PENDING_SYNC");
      const serverKeys = new Set(response.data.map((grn) => grn.idempotency_key));
      const merged = [...localPending.filter((grn) => !serverKeys.has(grn.idempotency_key)), ...response.data];
      OfflineEngine.cacheGRNs(merged);
      return merged;
    } catch {
      return OfflineEngine.getGRNs();
    }
  },

  async createGRN(payload: CreateGoodsReceivedNote): Promise<GoodsReceivedNote> {
    try {
      const response = await api.post<GoodsReceivedNote>("/grns", payload, { timeout: 15000 });
      return response.data;
    } catch (error) {
      if (!isNetworkUnavailable(error)) throw error;
      const user = getCachedUser();
      const suppliers = getLocal<Supplier[]>(K_SUPPLIERS, []);
      const products = getLocal<Product[]>(K_PRODUCTS, []);
      const supplier = payload.supplier ?? suppliers.find((item) => item.id === payload.supplier_id);
      const grnID = `offline-grn-${payload.idempotency_key}`;
      const offlineGRNNumber = `OFF-GRN-${payload.idempotency_key.slice(-8)}`;
      const items = payload.items.map((item, index) => {
        const product = item.product_id ? products.find((entry) => entry.id === item.product_id) : undefined;
        const productName = item.product?.name || product?.name || "Pending catalog product";
        const productID = item.product_id || `offline-product-${payload.idempotency_key}-${index}`;
        return {
          id: `${grnID}-item-${index}`,
          product_id: productID,
          product_name: productName,
          unit: item.product?.unit || product?.unit || "pcs",
          expected_qty: item.expected_qty,
          received_qty: item.received_qty,
          damaged_qty: item.damaged_qty,
          rejected_qty: item.rejected_qty,
          free_qty: item.free_qty,
          quality_released_qty: 0,
          unit_cost_cents: item.unit_cost_cents,
          batch_number: item.batch_number,
          expiry_date: item.expiry_date,
          line_total_cents: item.received_qty * item.unit_cost_cents,
        };
      });
      const grn: GoodsReceivedNote = {
        id: grnID,
        grn_number: offlineGRNNumber,
        local_transaction_id: payload.idempotency_key,
        idempotency_key: payload.idempotency_key,
        device_id: payload.device_id,
        supplier_id: payload.supplier_id || "offline-supplier",
        supplier_name: supplier?.name || "Supplier pending sync",
        po_number: payload.po_number,
        delivery_note_no: payload.delivery_note_no,
        supplier_invoice_no: payload.supplier_invoice_no,
        warehouse_location: payload.warehouse_location,
        receiving_date: new Date().toISOString(),
        freight_cents: payload.freight_cents,
        other_costs_cents: 0,
        total_value_cents: items.reduce((sum, item) => sum + item.line_total_cents, 0) + payload.freight_cents,
        status: "PENDING_SYNC",
        notes: payload.notes,
        received_by: user.id || "offline-user",
        received_by_name: user.name || "Offline receiver",
        created_at: new Date().toISOString(),
        items,
      };
      await OfflineEngine.saveGRN(grn, { ...payload, offline_grn_number: offlineGRNNumber });
      return grn;
    }
  },

  async getQualityInspections(): Promise<Array<Record<string, unknown>>> {
    try {
      const response = await api.get<Array<Record<string, unknown>>>("/quality");
      setLocal(K_QUALITY, response.data);
      return response.data;
    } catch {
      return getLocal<Array<Record<string, unknown>>>(K_QUALITY, []);
    }
  },

  async getQualityPending(): Promise<QualityPendingItem[]> {
    try {
      const response = await api.get<QualityPendingItem[]>("/quality/pending");
      return response.data;
    } catch {
      const queued = OfflineEngine.getSyncQueue().filter((item) => ["PENDING", "UPLOADING", "FAILED"].includes(item.status));
      const reserved = new Map<string, number>();
      queued.filter((item) => item.entity_type === "QUALITY_INSPECTION" && item.payload?.status === "passed").forEach((item) => {
        const key = `${item.payload.reference}:${item.payload.product_id}`;
        reserved.set(key, (reserved.get(key) || 0) + Number(item.payload.quantity_inspected || 0));
      });
      const pending: QualityPendingItem[] = [];
      OfflineEngine.getGRNs().filter((grn) => grn.status === "PENDING_SYNC" || grn.status === "PENDING_INSPECTION").forEach((grn) => {
        grn.items.forEach((line) => {
          const key = `${grn.grn_number}:${line.product_id}`;
          const available = line.received_qty - line.damaged_qty - line.rejected_qty + line.free_qty - (line.quality_released_qty || 0) - (reserved.get(key) || 0);
          if (available > 0) pending.push({ reference: grn.grn_number, source_type: "GRN", product_id: line.product_id, item_name: line.product_name, quantity: available, unit: line.unit || "pcs", details: "Received; held locally pending quality inspection" });
        });
      });
      return pending;
    }
  },

  async createQualityInspection(input: CreateQualityInspectionInput): Promise<Record<string, unknown>> {
    const payload = { ...input, idempotency_key: OfflineEngine.generateIdempotencyKey("QUALITY"), device_id: OfflineEngine.getDeviceId() };
    try {
      const response = await api.post<Record<string, unknown>>("/quality", payload);
      const current = getLocal<Array<Record<string, unknown>>>(K_QUALITY, []);
      setLocal(K_QUALITY, [response.data, ...current]);
      return response.data;
    } catch (error) {
      if (!isNetworkUnavailable(error)) throw error;
      const localInspection = { ...payload, id: `offline-quality-${payload.idempotency_key}`, inspector: getCachedUser().name || "Offline inspector", inspected_at: new Date().toISOString(), quantity_released: 0, sync_status: "PENDING" };
      await OfflineEngine.enqueue("QUALITY_INSPECTION", String(localInspection.id), payload, payload.idempotency_key);
      setLocal(K_QUALITY, [localInspection, ...getLocal<Array<Record<string, unknown>>>(K_QUALITY, [])]);
      return localInspection;
    }
  },

  async createSupplier(data: Omit<Supplier, "id">): Promise<Supplier> {
    const res = await api.post<Supplier>("/suppliers", data);
    const local = getLocal<Supplier[]>(K_SUPPLIERS, []);
    setLocal(K_SUPPLIERS, [...local, res.data]);
    return res.data;
  },

  async getRequisitions(): Promise<PurchaseRequisition[]> {
    try {
      const res = await api.get<PurchaseRequisition[]>("/requisitions", { timeout: 3500 });
      setLocal(K_REQS, res.data);
      return res.data;
    } catch {
      return getLocal<PurchaseRequisition[]>(K_REQS, []);
    }
  },

  async getRequisition(id: string): Promise<PurchaseRequisition> {
    const res = await api.get<PurchaseRequisition>(`/requisitions/${encodeURIComponent(id)}`);
    return res.data;
  },

  async transitionRequisition(id: string, action: "approve" | "reject"): Promise<void> {
    await api.post(`/requisitions/${encodeURIComponent(id)}/${action}`);
  },

  async createRequisition(req: any): Promise<PurchaseRequisition> {
    const res = await api.post<PurchaseRequisition>("/requisitions", req);
    const local = getLocal<PurchaseRequisition[]>(K_REQS, []);
    setLocal(K_REQS, [res.data, ...local]);
    return res.data;
  },

  async getLPOs(): Promise<LocalPurchaseOrder[]> {
    try {
      const res = await api.get<LocalPurchaseOrder[]>("/lpos", { timeout: 3500 });
      const queuedIds = new Set(OfflineEngine.getSyncQueue()
        .filter((item) => item.entity_type === "LPO_CREATE" && item.status !== "SYNCED")
        .map((item) => item.entity_id));
      const localPending = getLocal<LocalPurchaseOrder[]>(K_LPOS, []).filter((lpo) => queuedIds.has(lpo.id));
      const serverIds = new Set(res.data.map((lpo) => lpo.id));
      const merged = [...localPending.filter((lpo) => !serverIds.has(lpo.id)), ...res.data];
      setLocal(K_LPOS, merged);
      return merged;
    } catch {
      return getLocal<LocalPurchaseOrder[]>(K_LPOS, []);
    }
  },

  async createLPO(data: CreateLPOInput): Promise<LocalPurchaseOrder> {
    const key = data.idempotency_key || OfflineEngine.generateIdempotencyKey("LPO");
    const offlineLpoNumber = `OFF-${key.slice(-8)}`;
    const payload = { ...data, idempotency_key: key, device_id: data.device_id || OfflineEngine.getDeviceId(), offline_lpo_number: offlineLpoNumber };
    try {
      const res = await api.post<LocalPurchaseOrder>("/lpos", payload);
      const local = getLocal<LocalPurchaseOrder[]>(K_LPOS, []);
      setLocal(K_LPOS, [res.data, ...local.filter((lpo) => lpo.id !== res.data.id)]);
      return res.data;
    } catch (error) {
      if (!isNetworkUnavailable(error)) throw error;
      const user = getCachedUser();
      const supplier = payload.supplier ?? getLocal<Supplier[]>(K_SUPPLIERS, []).find((item) => item.id === payload.supplier_id);
      const localId = `offline-lpo-${key}`;
      const createdAt = new Date().toISOString();
      const lpo: LocalPurchaseOrder = {
        id: localId,
        pr_id: payload.pr_id,
        supplier_id: payload.supplier_id || "offline-supplier",
        supplier_name: supplier?.name || "Supplier pending sync",
        status: "draft",
        expected_date: payload.expected_date,
        total_amount: payload.items.reduce((sum, item) => sum + item.unit_cost * item.quantity_ordered, 0),
        created_by: user.id || "offline-user",
        created_by_name: user.name || "Offline user",
        lpo_number: offlineLpoNumber,
        created_at: createdAt,
        items: payload.items.map((item, index) => ({
          id: `offline-lpo-item-${key}-${index}`,
          lpo_id: localId,
          product_id: item.product_id,
          product_name: item.product_name,
          unit: item.unit || "pcs",
          quantity_ordered: item.quantity_ordered,
          quantity_received: 0,
          unit_cost: item.unit_cost,
          line_total: item.unit_cost * item.quantity_ordered,
        })),
      };
      await OfflineEngine.enqueue("LPO_CREATE", localId, payload, key);
      setLocal(K_LPOS, [lpo, ...getLocal<LocalPurchaseOrder[]>(K_LPOS, [])]);
      return lpo;
    }
  },

  async sendLPO(lpoId: string): Promise<void> {
    try {
      if (lpoId.startsWith("offline-lpo-")) throw new Error("Offline LPO send queued locally.");
      await api.post(`/lpos/${encodeURIComponent(lpoId)}/send`);
    } catch (error) {
      if (!lpoId.startsWith("offline-lpo-") && !isNetworkUnavailable(error)) throw error;
      await OfflineEngine.enqueue("LPO_SEND", lpoId, { local_lpo_id: lpoId });
    }
    const lpos = getLocal<LocalPurchaseOrder[]>(K_LPOS, []);
    setLocal(K_LPOS, lpos.map((lpo) =>
      lpo.id === lpoId ? { ...lpo, status: "sent" } : lpo
    ));
  },

  async receiveLPOGoods(
    lpoId: string,
    items: { lpo_item_id?: string; product_id?: string; received_quantity: number }[],
  ): Promise<void> {
    const lpos = getLocal<LocalPurchaseOrder[]>(K_LPOS, []);
    const receiptPayload = {
      items,
      idempotency_key: OfflineEngine.generateIdempotencyKey("LPO_RECEIVE"),
      device_id: OfflineEngine.getDeviceId(),
    };
    if (lpoId.startsWith("offline-lpo-")) {
      await OfflineEngine.enqueue("LPO_RECEIVE", lpoId, receiptPayload, receiptPayload.idempotency_key);
    } else {
      try {
        await api.post(`/lpos/${encodeURIComponent(lpoId)}/receive`, receiptPayload);
      } catch (error) {
        if (!isNetworkUnavailable(error)) throw error;
        await OfflineEngine.enqueue("LPO_RECEIVE", lpoId, receiptPayload, receiptPayload.idempotency_key);
      }
    }
    const updated = lpos.map((lpo) => {
      if (lpo.id !== lpoId) return lpo;
      const updatedItems = lpo.items.map((line) => {
        const received = items.find((item) =>
          item.lpo_item_id ? item.lpo_item_id === line.id : item.product_id === line.product_id
        );
        return received
          ? { ...line, quantity_received: line.quantity_received + received.received_quantity }
          : line;
      });
      const fullyReceived = updatedItems.every(
        (line) => line.quantity_received >= line.quantity_ordered,
      );
      return {
        ...lpo,
        items: updatedItems,
        status: fullyReceived ? "received" as const : "partially_received" as const,
      };
    });
    setLocal(K_LPOS, updated);
  },

  // --------------------------------------------------------------------------
  // REPORTS
  // --------------------------------------------------------------------------
  async getStockValuation(): Promise<StockValuationRow[]> {
    try {
      const res = await api.get<StockValuationRow[]>("/reports/stock-valuation", { timeout: 3500 });
      return res.data;
    } catch {
      const products = getLocal<Product[]>(K_PRODUCTS, []);
      const categories = getLocal<Category[]>(K_CATEGORIES, []);

      const map = new Map<string, { valuation: number; count: number }>();
      products.forEach((p) => {
        const catName = categories.find((c) => c.id === p.category_id)?.name || "General";
        const cur = map.get(catName) || { valuation: 0, count: 0 };
        cur.valuation += p.cost_cents * p.stock_qty;
        cur.count += p.stock_qty;
        map.set(catName, cur);
      });

      return Array.from(map.entries()).map(([cat, val]) => ({
        category_name: cat,
        warehouse_name: "Unknown store",
        valuation_cents: val.valuation,
        total_quantity: val.count,
      }));
    }
  },

  async getStockMovements(limit = 20): Promise<StockMovementRow[]> {
    try {
      const res = await api.get<StockMovementRow[]>("/reports/stock-movements", {
        params: { limit },
        timeout: 3500,
      });
      return res.data;
    } catch {
      return [];
    }
  },

  async getReorderSuggestions(): Promise<ReorderSuggestionRow[]> {
    try {
      const res = await api.get<ReorderSuggestionRow[]>("/reports/reorder-suggestions", { timeout: 3500 });
      return res.data;
    } catch {
      return [];
    }
  },
};
