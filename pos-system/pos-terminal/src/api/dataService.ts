import { api } from "./client";
import {
  Category,
  CreateGoodsReceivedNote,
  Customer,
  GoodsReceivedNote,
  LocalPurchaseOrder,
  Product,
  PurchaseRequisition,
  RoleInfo,
  Sale,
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

export type CreateLPOInput = {
  pr_id?: string;
  supplier_id?: string;
  supplier?: Pick<Supplier, "name" | "contact" | "payment_terms" | "lead_time_days">;
  expected_date: string;
  items: {
    product_id?: string;
    product_name: string;
    quantity_ordered: number;
    unit_cost: number;
  }[];
};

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
      setLocal(K_SALES, res.data);
      return res.data;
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
    const res = await api.post<Sale>("/sales", saleData);
    const created = res.data;
    const local = getLocal<Sale[]>(K_SALES, []);
    setLocal(K_SALES, [created, ...local]);
    return created;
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
    const [supplierResponse, productResponse] = await Promise.all([
      api.get<Supplier[]>("/suppliers", { timeout: 5000 }),
      api.get<Product[]>("/products", { params: { all: "true" }, timeout: 5000 }),
    ]);
    setLocal(K_SUPPLIERS, supplierResponse.data);
    setLocal(K_PRODUCTS, productResponse.data);
    return { suppliers: supplierResponse.data, products: productResponse.data };
  },

  async getGRNs(): Promise<GoodsReceivedNote[]> {
    const response = await api.get<GoodsReceivedNote[]>("/grns", { timeout: 8000 });
    return response.data;
  },

  async createGRN(payload: CreateGoodsReceivedNote): Promise<GoodsReceivedNote> {
    const response = await api.post<GoodsReceivedNote>("/grns", payload, { timeout: 15000 });
    return response.data;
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

  async createRequisition(req: any): Promise<PurchaseRequisition> {
    const res = await api.post<PurchaseRequisition>("/requisitions", req);
    const local = getLocal<PurchaseRequisition[]>(K_REQS, []);
    setLocal(K_REQS, [res.data, ...local]);
    return res.data;
  },

  async getLPOs(): Promise<LocalPurchaseOrder[]> {
    try {
      const res = await api.get<LocalPurchaseOrder[]>("/lpos", { timeout: 3500 });
      setLocal(K_LPOS, res.data);
      return res.data;
    } catch {
      return getLocal<LocalPurchaseOrder[]>(K_LPOS, []);
    }
  },

  async createLPO(data: CreateLPOInput): Promise<LocalPurchaseOrder> {
    const res = await api.post<LocalPurchaseOrder>("/lpos", data);
    const local = getLocal<LocalPurchaseOrder[]>(K_LPOS, []);
    setLocal(K_LPOS, [res.data, ...local]);
    return res.data;
  },

  async sendLPO(lpoId: string): Promise<void> {
    await api.post(`/lpos/${lpoId}/send`);
    const lpos = getLocal<LocalPurchaseOrder[]>(K_LPOS, []);
    setLocal(K_LPOS, lpos.map((lpo) =>
      lpo.id === lpoId ? { ...lpo, status: "sent" } : lpo
    ));
  },

  async receiveLPOGoods(
    lpoId: string,
    items: { lpo_item_id?: string; product_id?: string; received_quantity: number }[],
  ): Promise<void> {
    await api.post(`/lpos/${lpoId}/receive`, { items });
    const lpos = getLocal<LocalPurchaseOrder[]>(K_LPOS, []);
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

    const products = getLocal<Product[]>(K_PRODUCTS, []);
    const updatedProducts = products.map((p) => {
      const receivedQuantity = items
        .filter((item) => item.product_id === p.id)
        .reduce((total, item) => total + item.received_quantity, 0);
      if (receivedQuantity > 0) {
        validateStockAddition(p, receivedQuantity);
        return { ...p, stock_qty: p.stock_qty + receivedQuantity, quality_status: "passed" };
      }
      return p;
    });
    setLocal(K_PRODUCTS, updatedProducts);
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
};
