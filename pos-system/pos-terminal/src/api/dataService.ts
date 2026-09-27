import { api } from "./client";
import {
  Category,
  LocalPurchaseOrder,
  Product,
  PurchaseRequisition,
  RoleInfo,
  Sale,
  SaleReturn,
  StockValuationRow,
  Store,
  Supplier,
  User,
} from "@/types";
import {
  INITIAL_CATEGORIES,
  INITIAL_LPOS,
  INITIAL_PRODUCTS,
  INITIAL_REQUISITIONS,
  INITIAL_SALES,
  INITIAL_STORES,
  INITIAL_SUPPLIERS,
  INITIAL_USERS,
} from "./demoData";

// Local storage keys
const K_PRODUCTS = "hagon_products";
const K_CATEGORIES = "hagon_categories";
const K_SALES = "hagon_sales";
const K_USERS = "hagon_users";
const K_STORES = "hagon_stores";
const K_SUPPLIERS = "hagon_suppliers";
const K_REQS = "hagon_requisitions";
const K_LPOS = "hagon_lpos";

function getLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) {
      localStorage.setItem(key, JSON.stringify(fallback));
      return fallback;
    }
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function setLocal<T>(key: string, val: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch (e) {
    console.error("Local storage error:", e);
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
      const local = getLocal<Product[]>(K_PRODUCTS, INITIAL_PRODUCTS);
      return all ? local : local.filter((p) => p.active);
    }
  },

  async createProduct(p: Omit<Product, "id">): Promise<Product> {
    try {
      const res = await api.post("/products", p);
      const newId = res.data?.id || `prod-${Date.now()}`;
      const newProduct: Product = { ...p, id: newId };
      const local = getLocal<Product[]>(K_PRODUCTS, INITIAL_PRODUCTS);
      setLocal(K_PRODUCTS, [newProduct, ...local]);
      return newProduct;
    } catch {
      const newProduct: Product = {
        ...p,
        id: `prod-${Date.now()}`,
      };
      const local = getLocal<Product[]>(K_PRODUCTS, INITIAL_PRODUCTS);
      const updated = [newProduct, ...local];
      setLocal(K_PRODUCTS, updated);
      return newProduct;
    }
  },

  async updateProduct(id: string, p: Partial<Product>): Promise<void> {
    try {
      await api.put(`/products/${id}`, p);
    } catch {
      // fallback local update
    }
    const local = getLocal<Product[]>(K_PRODUCTS, INITIAL_PRODUCTS);
    const updated = local.map((item) =>
      item.id === id ? { ...item, ...p } : item
    );
    setLocal(K_PRODUCTS, updated);
  },

  async deactivateProduct(id: string): Promise<void> {
    try {
      await api.delete(`/products/${id}`);
    } catch {
      // fallback
    }
    const local = getLocal<Product[]>(K_PRODUCTS, INITIAL_PRODUCTS);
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
    try {
      await api.patch(`/products/${productId}/stock`, {
        change_qty: changeQty,
        reason,
        warehouse_id: warehouseId,
      });
    } catch {
      // fallback local
    }
    const local = getLocal<Product[]>(K_PRODUCTS, INITIAL_PRODUCTS);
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
      return getLocal<Category[]>(K_CATEGORIES, INITIAL_CATEGORIES);
    }
  },

  async createCategory(name: string): Promise<Category> {
    try {
      const res = await api.post("/categories", { name });
      const cat: Category = { id: res.data?.id || `cat-${Date.now()}`, name };
      const local = getLocal<Category[]>(K_CATEGORIES, INITIAL_CATEGORIES);
      setLocal(K_CATEGORIES, [...local, cat]);
      return cat;
    } catch {
      const cat: Category = { id: `cat-${Date.now()}`, name };
      const local = getLocal<Category[]>(K_CATEGORIES, INITIAL_CATEGORIES);
      setLocal(K_CATEGORIES, [...local, cat]);
      return cat;
    }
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
      let sales = getLocal<Sale[]>(K_SALES, INITIAL_SALES);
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
      const sales = getLocal<Sale[]>(K_SALES, INITIAL_SALES);
      return sales.find((s) => s.id === id) || null;
    }
  },

  async createSale(saleData: any): Promise<Sale> {
    try {
      const res = await api.post("/sales", saleData);
      const created = res.data as Sale;
      const local = getLocal<Sale[]>(K_SALES, INITIAL_SALES);
      setLocal(K_SALES, [created, ...local]);

      // Deduct stock in local cache as well
      const products = getLocal<Product[]>(K_PRODUCTS, INITIAL_PRODUCTS);
      const updatedProducts = products.map((prod) => {
        const soldItem = saleData.items?.find((i: any) => i.product_id === prod.id);
        if (soldItem) {
          return {
            ...prod,
            stock_qty: Math.max(0, prod.stock_qty - soldItem.quantity),
          };
        }
        return prod;
      });
      setLocal(K_PRODUCTS, updatedProducts);

      return created;
    } catch {
      // Fallback local sale creation
      const receiptNo = `REC-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${Math.floor(100 + Math.random() * 900)}`;
      const totalCents = saleData.items.reduce((sum: number, it: any) => {
        const prod = INITIAL_PRODUCTS.find((p) => p.id === it.product_id);
        return sum + (prod ? prod.price_cents * it.quantity : 0);
      }, 0);

      const items = saleData.items.map((it: any) => {
        const prod = INITIAL_PRODUCTS.find((p) => p.id === it.product_id);
        return {
          id: `si-${Date.now()}-${Math.random().toString(36).substring(7)}`,
          sale_id: `sale-${Date.now()}`,
          product_id: it.product_id,
          product_name: prod ? prod.name : "Product Item",
          unit_price_cents: prod ? prod.price_cents : 0,
          quantity: it.quantity,
          line_total_cents: (prod ? prod.price_cents : 0) * it.quantity,
        };
      });

      const newSale: Sale = {
        id: `sale-${Date.now()}`,
        receipt_no: receiptNo,
        store_id: "store-1",
        store_name: "Main Flagship Store",
        cashier_id: "usr-current",
        cashier_name: "Active Cashier",
        subtotal_cents: totalCents,
        discount_cents: saleData.discount_cents || 0,
        tax_cents: Math.round(totalCents * 0.16),
        total_cents: totalCents - (saleData.discount_cents || 0),
        payment_method: saleData.payments?.[0]?.method || "cash",
        amount_tendered_cents: saleData.amount_tendered_cents,
        change_cents: saleData.amount_tendered_cents
          ? Math.max(0, saleData.amount_tendered_cents - totalCents)
          : 0,
        status: "completed",
        printed: true,
        created_at: new Date().toISOString(),
        customer_name: saleData.customer_name,
        customer_phone: saleData.customer_phone,
        items,
        payments: saleData.payments || [],
      };

      const local = getLocal<Sale[]>(K_SALES, INITIAL_SALES);
      setLocal(K_SALES, [newSale, ...local]);

      // Deduct stock
      const products = getLocal<Product[]>(K_PRODUCTS, INITIAL_PRODUCTS);
      const updatedProducts = products.map((prod) => {
        const soldItem = saleData.items?.find((i: any) => i.product_id === prod.id);
        if (soldItem) {
          return {
            ...prod,
            stock_qty: Math.max(0, prod.stock_qty - soldItem.quantity),
          };
        }
        return prod;
      });
      setLocal(K_PRODUCTS, updatedProducts);

      return newSale;
    }
  },

  async voidSale(id: string): Promise<void> {
    try {
      await api.post(`/sales/${id}/void`);
    } catch {
      // fallback
    }
    const sales = getLocal<Sale[]>(K_SALES, INITIAL_SALES);
    const saleToVoid = sales.find((s) => s.id === id);
    const updated = sales.map((s) =>
      s.id === id ? { ...s, status: "voided" as const } : s
    );
    setLocal(K_SALES, updated);

    // restore stock if found in local
    if (saleToVoid?.items) {
      const products = getLocal<Product[]>(K_PRODUCTS, INITIAL_PRODUCTS);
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

  async returnSale(id: string, payload: { items: { product_id: string; quantity: number }[]; reason: string }): Promise<SaleReturn> {
    try {
      const res = await api.post(`/sales/${id}/return`, payload);
      return res.data;
    } catch {
      const sales = getLocal<Sale[]>(K_SALES, INITIAL_SALES);
      const updated = sales.map((s) =>
        s.id === id ? { ...s, status: "refunded" as const } : s
      );
      setLocal(K_SALES, updated);

      return {
        id: `ret-${Date.now()}`,
        sale_id: id,
        returned_by: "usr-current",
        reason: payload.reason,
        created_at: new Date().toISOString(),
        items: payload.items.map((i) => ({
          product_id: i.product_id,
          quantity: i.quantity,
          refund_amount_cents: 0,
        })),
      };
    }
  },

  // --------------------------------------------------------------------------
  // USERS & STAFF
  // --------------------------------------------------------------------------
  async getUsers(): Promise<User[]> {
    try {
      const res = await api.get<User[]>("/users", { timeout: 3500 });
      setLocal(K_USERS, res.data);
      return res.data;
    } catch {
      return getLocal<User[]>(K_USERS, INITIAL_USERS);
    }
  },

  async createUser(userData: {
    name: string;
    email: string;
    password: string;
    role_id: string;
    store_id: string;
  }): Promise<User> {
    try {
      const res = await api.post("/users", userData);
      const created = res.data as User;
      const local = getLocal<User[]>(K_USERS, INITIAL_USERS);
      setLocal(K_USERS, [...local, created]);
      return created;
    } catch {
      const roleMap: Record<string, any> = {
        "role-admin": "admin",
        "role-manager": "manager",
        "role-cashier": "cashier",
        "role-procurement": "procurement",
        admin: "admin",
        manager: "manager",
        cashier: "cashier",
      };
      const stores = getLocal<Store[]>(K_STORES, INITIAL_STORES);
      const store = stores.find((s) => s.id === userData.store_id);

      const newUser: User = {
        id: `usr-${Date.now()}`,
        name: userData.name,
        email: userData.email,
        role: roleMap[userData.role_id] || "cashier",
        role_id: userData.role_id,
        role_name: userData.role_id.replace("role-", ""),
        store_id: userData.store_id,
        store_name: store ? store.name : "Main Flagship Store",
        active: true,
        created_at: new Date().toISOString(),
      };
      const local = getLocal<User[]>(K_USERS, INITIAL_USERS);
      setLocal(K_USERS, [...local, newUser]);
      return newUser;
    }
  },

  async toggleUserActive(id: string, currentActive: boolean): Promise<void> {
    try {
      await api.patch(`/users/${id}/active`, { active: !currentActive });
    } catch {
      // fallback
    }
    const local = getLocal<User[]>(K_USERS, INITIAL_USERS);
    const updated = local.map((u) =>
      u.id === id ? { ...u, active: !currentActive } : u
    );
    setLocal(K_USERS, updated);
  },

  async getRoles(): Promise<RoleInfo[]> {
    try {
      const res = await api.get<RoleInfo[]>("/users/roles", { timeout: 3500 });
      return res.data;
    } catch {
      return [
        { id: "role-admin", name: "admin", description: "Full administrator privileges" },
        { id: "role-manager", name: "manager", description: "Store manager for sales & stock" },
        { id: "role-cashier", name: "cashier", description: "Cashier handling POS till transactions" },
        { id: "role-procurement", name: "procurement", description: "Procurement & Purchase orders" },
        { id: "role-storekeeper", name: "storekeeper", description: "Storekeeper inventory management" },
      ];
    }
  },

  async getStores(): Promise<Store[]> {
    try {
      const res = await api.get<Store[]>("/users/stores", { timeout: 3500 });
      setLocal(K_STORES, res.data);
      return res.data;
    } catch {
      return getLocal<Store[]>(K_STORES, INITIAL_STORES);
    }
  },

  async createStore(name: string, location: string): Promise<Store> {
    try {
      const res = await api.post("/users/stores", { name, location });
      const store: Store = { id: res.data?.id || `store-${Date.now()}`, name, location };
      const local = getLocal<Store[]>(K_STORES, INITIAL_STORES);
      setLocal(K_STORES, [...local, store]);
      return store;
    } catch {
      const store: Store = { id: `store-${Date.now()}`, name, location };
      const local = getLocal<Store[]>(K_STORES, INITIAL_STORES);
      setLocal(K_STORES, [...local, store]);
      return store;
    }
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
      return getLocal<Supplier[]>(K_SUPPLIERS, INITIAL_SUPPLIERS);
    }
  },

  async createSupplier(data: Omit<Supplier, "id">): Promise<Supplier> {
    try {
      const res = await api.post("/suppliers", data);
      const created = res.data;
      const local = getLocal<Supplier[]>(K_SUPPLIERS, INITIAL_SUPPLIERS);
      setLocal(K_SUPPLIERS, [...local, created]);
      return created;
    } catch {
      const created: Supplier = { ...data, id: `sup-${Date.now()}` };
      const local = getLocal<Supplier[]>(K_SUPPLIERS, INITIAL_SUPPLIERS);
      setLocal(K_SUPPLIERS, [...local, created]);
      return created;
    }
  },

  async getRequisitions(): Promise<PurchaseRequisition[]> {
    try {
      const res = await api.get<PurchaseRequisition[]>("/requisitions", { timeout: 3500 });
      setLocal(K_REQS, res.data);
      return res.data;
    } catch {
      return getLocal<PurchaseRequisition[]>(K_REQS, INITIAL_REQUISITIONS);
    }
  },

  async createRequisition(req: any): Promise<PurchaseRequisition> {
    try {
      const res = await api.post("/requisitions", req);
      const created = res.data;
      const local = getLocal<PurchaseRequisition[]>(K_REQS, INITIAL_REQUISITIONS);
      setLocal(K_REQS, [created, ...local]);
      return created;
    } catch {
      const created: PurchaseRequisition = {
        id: `pr-${Date.now()}`,
        requested_by: "usr-current",
        requested_by_name: "Active Staff",
        store_id: req.store_id || "store-1",
        status: "draft",
        notes: req.notes || "",
        created_at: new Date().toISOString(),
        items: req.items || [],
      };
      const local = getLocal<PurchaseRequisition[]>(K_REQS, INITIAL_REQUISITIONS);
      setLocal(K_REQS, [created, ...local]);
      return created;
    }
  },

  async getLPOs(): Promise<LocalPurchaseOrder[]> {
    try {
      const res = await api.get<LocalPurchaseOrder[]>("/lpos", { timeout: 3500 });
      setLocal(K_LPOS, res.data);
      return res.data;
    } catch {
      return getLocal<LocalPurchaseOrder[]>(K_LPOS, INITIAL_LPOS);
    }
  },

  async createLPO(data: any): Promise<LocalPurchaseOrder> {
    const res = await api.post<LocalPurchaseOrder>("/lpos", data);
    const created = res.data;
    const local = getLocal<LocalPurchaseOrder[]>(K_LPOS, INITIAL_LPOS);
    setLocal(K_LPOS, [created, ...local]);
    return created;
  },

  async sendLPO(lpoId: string): Promise<void> {
    await api.post(`/lpos/${lpoId}/send`);
    const lpos = getLocal<LocalPurchaseOrder[]>(K_LPOS, INITIAL_LPOS);
    setLocal(K_LPOS, lpos.map((lpo) =>
      lpo.id === lpoId ? { ...lpo, status: "sent" } : lpo
    ));
  },

  async receiveLPOGoods(
    lpoId: string,
    items: { lpo_item_id?: string; product_id?: string; received_quantity: number }[],
  ): Promise<void> {
    await api.post(`/lpos/${lpoId}/receive`, { items });
    const lpos = getLocal<LocalPurchaseOrder[]>(K_LPOS, INITIAL_LPOS);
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

    // restock products
    const products = getLocal<Product[]>(K_PRODUCTS, INITIAL_PRODUCTS);
    const updatedProducts = products.map((p) => {
      const receivedQuantity = items
        .filter((item) => item.product_id === p.id)
        .reduce((total, item) => total + item.received_quantity, 0);
      if (receivedQuantity > 0) return { ...p, stock_qty: p.stock_qty + receivedQuantity };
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
      const products = getLocal<Product[]>(K_PRODUCTS, INITIAL_PRODUCTS);
      const categories = getLocal<Category[]>(K_CATEGORIES, INITIAL_CATEGORIES);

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
        warehouse_name: "Main Flagship Store",
        valuation_cents: val.valuation,
        total_quantity: val.count,
      }));
    }
  },
};
