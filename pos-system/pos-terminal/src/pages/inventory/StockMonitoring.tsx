import React, { useEffect, useState } from "react";
import { isAxiosError } from "axios";
import { Category, Product, Supplier } from "@/types";
import { DataService } from "@/api/dataService";
import { formatMoney } from "@/hooks/money";
import ProductModal from "@/features/catalog/components/ProductModal";
import StockAdjustmentModal from "@/features/inventory/components/StockAdjustmentModal";
import CategoryModal from "@/features/catalog/components/CategoryModal";
import { useAuthStore } from "@/store/authStore";
import {
  Boxes,
  Plus,
  Search,
  AlertTriangle,
  Layers,
  Edit,
  Trash2,
  Tag,
  PackageX,
} from "lucide-react";

function getErrorMessage(error: unknown): string {
  if (isAxiosError<{ error?: string }>(error)) {
    return error.response?.data?.error || error.message;
  }
  return error instanceof Error ? error.message : "Unable to save the stock change.";
}

export default function StockMonitoring() {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionError, setActionError] = useState<string | null>(null);
  const user = useAuthStore((state) => state.user);
  const canManageCatalog = user?.role === "admin";
  const canAdjustStock = ["admin", "manager", "storekeeper"].includes(user?.role || "");

  // Filters
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [stockStatusFilter, setStockStatusFilter] = useState<"all" | "low" | "out" | "inactive" | "inspection">("all");

  // Modals
  const [showProductModal, setShowProductModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [showAdjustModal, setShowAdjustModal] = useState(false);
  const [adjustProductId, setAdjustProductId] = useState<string | undefined>();
  const [showCategoryModal, setShowCategoryModal] = useState(false);

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    setLoading(true);
    try {
      const [pList, cList, supplierList] = await Promise.all([
        DataService.getProducts(true),
        DataService.getCategories(),
        DataService.getSuppliers(),
      ]);
      setProducts(pList);
      setCategories(cList);
      setSuppliers(supplierList);
    } finally {
      setLoading(false);
    }
  }

  // Stock KPI calculations
  const activeProducts = products.filter((p) => p.active);
  const totalValuationCost = activeProducts.reduce(
    (sum, p) => sum + p.cost_cents * p.stock_qty,
    0
  );
  const totalValuationRetail = activeProducts.reduce(
    (sum, p) => sum + p.price_cents * p.stock_qty,
    0
  );
  const lowStockItems = activeProducts.filter(
    (p) => p.stock_qty > 0 && p.stock_qty <= p.reorder_level
  );
  const outOfStockItems = activeProducts.filter((p) => p.stock_qty <= 0);
  const pendingInspectionItems = activeProducts.filter(
    (p) => (p.pending_inspection_qty ?? 0) > 0 || (p.quality_status && p.quality_status !== "passed")
  );

  // Handlers
  const handleSaveProduct = async (data: Omit<Product, "id">, id?: string) => {
    setActionError(null);
    try {
      if (id) {
        await DataService.updateProduct(id, data);
      } else {
        await DataService.createProduct(data);
      }
      await loadData();
    } catch (error) {
      setActionError(getErrorMessage(error));
      throw error;
    }
  };

  const handleDeactivate = async (id: string, name: string) => {
    if (!confirm(`Are you sure you want to deactivate "${name}"? It will be hidden from the cashier checkout screen.`)) {
      return;
    }
    setActionError(null);
    try {
      await DataService.deactivateProduct(id);
      await loadData();
    } catch (error) {
      setActionError(getErrorMessage(error));
    }
  };

  const handleAdjustStock = async (
    productId: string,
    delta: number,
    reason: "restock" | "adjustment"
  ) => {
    setActionError(null);
    try {
      await DataService.adjustStock(productId, delta, reason);
      await loadData();
    } catch (error) {
      setActionError(getErrorMessage(error));
      throw error;
    }
  };

  const handleCreateCategory = async (name: string) => {
    setActionError(null);
    try {
      await DataService.createCategory(name);
      await loadData();
    } catch (error) {
      setActionError(getErrorMessage(error));
      throw error;
    }
  };

  // Filtered list
  const filteredProducts = products.filter((p) => {
    const q = search.toLowerCase();
    const matchSearch =
      !search ||
      p.name.toLowerCase().includes(q) ||
      p.sku.toLowerCase().includes(q) ||
      (p.barcode && p.barcode.includes(q));

    const matchCategory =
      categoryFilter === "all" || p.category_id === categoryFilter;

    let matchStatus = true;
    if (stockStatusFilter === "low") {
      matchStatus = p.active && p.stock_qty > 0 && p.stock_qty <= p.reorder_level;
    } else if (stockStatusFilter === "out") {
      matchStatus = p.active && p.stock_qty <= 0;
    } else if (stockStatusFilter === "inspection") {
      matchStatus = (p.pending_inspection_qty ?? 0) > 0 || (!!p.quality_status && p.quality_status !== "passed");
    } else if (stockStatusFilter === "inactive") {
      matchStatus = !p.active;
    }

    return matchSearch && matchCategory && matchStatus;
  });

  return (
    <div style={styles.container}>
      {/* Top Header */}
      <div style={styles.topHeader}>
        <div>
          <h1 style={styles.pageTitle}>Stock Monitoring &amp; Inventory</h1>
          <div style={styles.pageSubtitle}>
            Live stock audits, valuation analysis, reorder alerts, and catalog management
          </div>
        </div>
        <div style={styles.headerActions}>
          {canManageCatalog && <button
            style={styles.btnSecondary}
            onClick={() => setShowCategoryModal(true)}
          >
            <Tag size={15} />
            <span>Categories</span>
          </button>}

          {canAdjustStock && <button
            style={styles.btnSecondary}
            onClick={() => {
              setAdjustProductId(undefined);
              setShowAdjustModal(true);
            }}
          >
            <Layers size={15} />
            <span>Adjust Stock</span>
          </button>}

          {canManageCatalog && <button
            style={styles.btnPrimary}
            onClick={() => {
              setEditingProduct(null);
              setShowProductModal(true);
            }}
          >
            <Plus size={16} />
            <span>Add Product</span>
          </button>}
        </div>
      </div>
      {actionError && (
        <div role="alert" style={styles.actionError}>
          {actionError}
        </div>
      )}

      {/* KPI Cards */}
      <div style={styles.kpiGrid}>
        <div style={styles.kpiCard}>
          <div style={styles.kpiLabel}>STOCK VALUATION (COST)</div>
          <div style={styles.kpiValue}>{formatMoney(totalValuationCost)}</div>
          <div style={styles.kpiSub}>Wholesale value on hand</div>
        </div>

        <div style={styles.kpiCard}>
          <div style={styles.kpiLabel}>RETAIL VALUATION (SALES)</div>
          <div style={{ ...styles.kpiValue, color: "#60a5fa" }}>
            {formatMoney(totalValuationRetail)}
          </div>
          <div style={styles.kpiSub}>Estimated gross value</div>
        </div>

        <div
          style={{
            ...styles.kpiCard,
            cursor: "pointer",
            ...(stockStatusFilter === "low" ? styles.kpiCardActive : {}),
          }}
          onClick={() =>
            setStockStatusFilter(stockStatusFilter === "low" ? "all" : "low")
          }
        >
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <span style={styles.kpiLabel}>LOW STOCK ALERTS</span>
            <AlertTriangle size={14} color="#f59e0b" />
          </div>
          <div style={{ ...styles.kpiValue, color: lowStockItems.length > 0 ? "#fbbf24" : "var(--hagon-text-muted)" }}>
            {lowStockItems.length}
          </div>
          <div style={styles.kpiSub}>Needs replenishment</div>
        </div>

        <div
          style={{
            ...styles.kpiCard,
            cursor: "pointer",
            ...(stockStatusFilter === "out" ? styles.kpiCardActive : {}),
          }}
          onClick={() =>
            setStockStatusFilter(stockStatusFilter === "out" ? "all" : "out")
          }
        >
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <span style={styles.kpiLabel}>OUT OF STOCK</span>
            <PackageX size={14} color="#ef4444" />
          </div>
          <div style={{ ...styles.kpiValue, color: outOfStockItems.length > 0 ? "#f87171" : "var(--hagon-text-muted)" }}>
            {outOfStockItems.length}
          </div>
          <div style={styles.kpiSub}>Immediate restock required</div>
        </div>

        <div
          style={{
            ...styles.kpiCard,
            cursor: "pointer",
            ...(stockStatusFilter === "inspection" ? styles.kpiCardActive : {}),
          }}
          onClick={() =>
            setStockStatusFilter(stockStatusFilter === "inspection" ? "all" : "inspection")
          }
        >
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <span style={styles.kpiLabel}>PENDING INSPECTION</span>
            <AlertTriangle size={14} color="#f59e0b" />
          </div>
          <div style={{ ...styles.kpiValue, color: pendingInspectionItems.length > 0 ? "#fbbf24" : "var(--hagon-text-muted)" }}>
            {pendingInspectionItems.length}
          </div>
          <div style={styles.kpiSub}>Held until quality sign-off</div>
        </div>
      </div>

      {/* Low Stock Warning Banner if any */}
      {lowStockItems.length > 0 && stockStatusFilter === "all" && (
        <div style={styles.alertBanner}>
          <AlertTriangle size={18} color="#f59e0b" style={{ flexShrink: 0 }} />
          <div style={{ flex: 1 }}>
            <strong>Low Inventory Warning:</strong> {lowStockItems.length} item(s) have
            fallen below their designated reorder threshold.
          </div>
          <button
            style={styles.bannerActionBtn}
            onClick={() => setStockStatusFilter("low")}
          >
            View Low Stock ({lowStockItems.length})
          </button>
        </div>
      )}

      {/* Filter and Search Bar */}
      <div style={styles.filterCard}>
        <div style={styles.searchWrap}>
          <Search size={16} color="var(--hagon-text-muted)" />
          <input
            style={styles.searchInput}
            placeholder="Search by SKU, barcode, or product name..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div style={styles.filterGroup}>
          {/* Category Dropdown */}
          <div style={styles.filterItem}>
            <span style={styles.filterLabel}>Category:</span>
            <select
              style={styles.select}
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="all">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {/* Quick Filter Buttons */}
          <div style={styles.btnPillGroup}>
            {[
              { id: "all", label: `All (${products.length})` },
              { id: "low", label: `Low Stock (${lowStockItems.length})` },
              { id: "out", label: `Out of Stock (${outOfStockItems.length})` },
              { id: "inspection", label: `Pending Inspection (${pendingInspectionItems.length})` },
              { id: "inactive", label: "Inactive" },
            ].map((p) => (
              <button
                key={p.id}
                style={{
                  ...styles.btnPill,
                  ...(stockStatusFilter === p.id ? styles.btnPillActive : {}),
                }}
                onClick={() => setStockStatusFilter(p.id as any)}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Products & Inventory Table */}
      <div style={styles.tableCard}>
        {loading ? (
          <div style={styles.loadingWrap}>Loading inventory data...</div>
        ) : filteredProducts.length === 0 ? (
          <div style={styles.emptyWrap}>
            <Boxes size={40} color="var(--hagon-text-dark)" />
            <p style={{ marginTop: 10, color: "var(--hagon-text-muted)" }}>No products matched your search or filters.</p>
          </div>
        ) : (
          <table style={styles.table}>
            <thead>
              <tr style={styles.tableHeadRow}>
                <th style={styles.th}>SKU / Barcode</th>
                <th style={styles.th}>Product Name</th>
                <th style={styles.th}>Category</th>
                <th style={{ ...styles.th, textAlign: "right" }}>Cost (KES)</th>
                <th style={{ ...styles.th, textAlign: "right" }}>Price (KES)</th>
                <th style={{ ...styles.th, textAlign: "center" }}>Margin</th>
                <th style={{ ...styles.th, textAlign: "center" }}>Stock On Hand</th>
                <th style={{ ...styles.th, textAlign: "center" }}>Reorder Lvl</th>
                <th style={{ ...styles.th, textAlign: "center" }}>Status</th>
                <th style={{ ...styles.th, textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredProducts.map((p) => {
                const isOutOfStock = p.stock_qty <= 0;
                const isLowStock = p.stock_qty > 0 && p.stock_qty <= p.reorder_level;
                const margin =
                  p.price_cents > 0
                    ? Math.round(((p.price_cents - p.cost_cents) / p.price_cents) * 100)
                    : 0;

                return (
                  <tr key={p.id} style={styles.tableRow}>
                    <td style={styles.td}>
                      <div style={styles.skuText}>{p.sku}</div>
                      {p.barcode && <div style={styles.barcodeText}>{p.barcode}</div>}
                    </td>

                    <td style={styles.td}>
                      <div style={styles.prodName}>{p.name}</div>
                      <div style={styles.unitText}>Unit: {p.unit || "pcs"}</div>
                    </td>

                    <td style={styles.td}>
                      <span style={styles.catBadge}>
                        {p.category_name || "General"}
                      </span>
                    </td>

                    <td style={{ ...styles.td, textAlign: "right", color: "var(--hagon-text-muted)" }}>
                      {formatMoney(p.cost_cents)}
                    </td>

                    <td style={{ ...styles.td, textAlign: "right", fontWeight: 700, color: "var(--hagon-text-pure)" }}>
                      {formatMoney(p.price_cents)}
                    </td>

                    <td style={{ ...styles.td, textAlign: "center" }}>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          color: margin > 25 ? "#34d399" : margin > 10 ? "#fbbf24" : "#f87171",
                        }}
                      >
                        {margin}%
                      </span>
                    </td>

                    <td style={{ ...styles.td, textAlign: "center" }}>
                      <span
                        style={{
                          fontSize: 14,
                          fontWeight: 800,
                          fontFamily: "'JetBrains Mono', monospace",
                          color: isOutOfStock ? "#f87171" : isLowStock ? "#fbbf24" : "#34d399",
                        }}
                      >
                        {p.stock_qty}
                      </span>
                    </td>

                    <td style={{ ...styles.td, textAlign: "center", color: "var(--hagon-text-dark)" }}>
                      {p.reorder_level}
                    </td>

                    <td style={{ ...styles.td, textAlign: "center" }}>
                      {!p.active ? (
                        <span style={styles.statusInactive}>Inactive</span>
                      ) : (p.pending_inspection_qty ?? 0) > 0 || (p.quality_status && p.quality_status !== "passed") ? (
                        <span style={styles.statusPending}>Pending inspection: {p.pending_inspection_qty ?? 0}</span>
                      ) : isOutOfStock ? (
                        <span style={styles.statusOut}>Out of Stock</span>
                      ) : isLowStock ? (
                        <span style={styles.statusLow}>Low Stock</span>
                      ) : (
                        <span style={styles.statusGood}>In Stock</span>
                      )}
                    </td>

                    <td style={{ ...styles.td, textAlign: "right" }}>
                      <div style={styles.actionRow}>
                        {canAdjustStock && <button
                          style={styles.actionBtnStock}
                          onClick={() => {
                            setAdjustProductId(p.id);
                            setShowAdjustModal(true);
                          }}
                          title="Adjust Stock / Restock"
                        >
                          <Layers size={13} />
                          <span>Restock</span>
                        </button>}

                        {canManageCatalog && <button
                          style={styles.actionBtnEdit}
                          onClick={() => {
                            setEditingProduct(p);
                            setShowProductModal(true);
                          }}
                          title="Edit Product"
                        >
                          <Edit size={14} />
                        </button>}

                        {canManageCatalog && p.active && (
                          <button
                            style={styles.actionBtnDeact}
                            onClick={() => handleDeactivate(p.id, p.name)}
                            title="Deactivate Product"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Modals */}
      {showProductModal && (
        <ProductModal
          product={editingProduct}
          categories={categories}
          suppliers={suppliers}
          onClose={() => setShowProductModal(false)}
          onSave={handleSaveProduct}
          onOpenCategoryModal={() => setShowCategoryModal(true)}
        />
      )}

      {showAdjustModal && (
        <StockAdjustmentModal
          products={products.filter((p) => p.active)}
          initialProductId={adjustProductId}
          onClose={() => setShowAdjustModal(false)}
          onAdjust={handleAdjustStock}
        />
      )}

      {showCategoryModal && (
        <CategoryModal
          onClose={() => setShowCategoryModal(false)}
          onSave={handleCreateCategory}
        />
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    padding: "24px 32px",
    display: "flex",
    flexDirection: "column",
    gap: 20,
    backgroundColor: "var(--hagon-bg)",
    minHeight: "100%",
  },
  topHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  },
  pageTitle: {
    fontSize: 22,
    fontWeight: 900,
    color: "var(--hagon-text-pure)",
    letterSpacing: "0.02em",
  },
  pageSubtitle: {
    fontSize: 12.5,
    color: "var(--hagon-text-dark)",
    marginTop: 2,
  },
  headerActions: {
    display: "flex",
    gap: 10,
  },
  btnPrimary: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    backgroundColor: "var(--hagon-primary)",
    color: "#fff",
    border: "1px solid var(--hagon-primary-hover)",
    padding: "9px 16px",
    borderRadius: 6,
    fontSize: 12.5,
    fontWeight: 800,
    cursor: "pointer",
    boxShadow: "0 4px 14px rgba(32, 163, 152, 0.22)",
  },
  btnSecondary: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    backgroundColor: "var(--hagon-surface-2)",
    border: "1px solid var(--hagon-border)",
    color: "var(--hagon-text-pure)",
    padding: "9px 14px",
    borderRadius: 6,
    fontSize: 12.5,
    fontWeight: 700,
    cursor: "pointer",
  },
  kpiGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(4, 1fr)",
    gap: 16,
  },
  actionError: {
    margin: "0 0 16px",
    padding: "10px 12px",
    color: "#fecaca",
    background: "rgba(220, 38, 38, 0.12)",
    border: "1px solid rgba(220, 38, 38, 0.35)",
    borderRadius: 6,
    fontSize: 13,
  },
  kpiCard: {
    backgroundColor: "var(--hagon-surface-1)",
    border: "1px solid var(--hagon-border)",
    borderRadius: 8,
    padding: "16px 18px",
    display: "flex",
    flexDirection: "column",
    gap: 4,
    cursor: "pointer",
  },
  kpiCardActive: {
    borderColor: "var(--hagon-primary)",
    backgroundColor: "var(--hagon-primary-soft)",
  },
  kpiLabel: {
    fontSize: 10.5,
    fontWeight: 800,
    color: "var(--hagon-text-dark)",
    letterSpacing: "0.06em",
  },
  kpiValue: {
    fontSize: 24,
    fontWeight: 900,
    color: "var(--hagon-text-pure)",
    fontFamily: "'JetBrains Mono', monospace",
  },
  kpiSub: {
    fontSize: 11.5,
    color: "var(--hagon-text-muted)",
  },
  alertBanner: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    background: "rgba(234, 179, 8, 0.1)",
    border: "1px solid rgba(234, 179, 8, 0.25)",
    borderRadius: 8,
    padding: "12px 18px",
    color: "#fde047",
    fontSize: 12.5,
  },
  bannerActionBtn: {
    backgroundColor: "#eab308",
    color: "#000",
    fontWeight: 800,
    padding: "6px 12px",
    borderRadius: 4,
    fontSize: 11.5,
    border: "none",
    cursor: "pointer",
  },
  filterCard: {
    backgroundColor: "var(--hagon-surface-1)",
    border: "1px solid var(--hagon-border)",
    borderRadius: 8,
    padding: 16,
    display: "flex",
    flexDirection: "column",
    gap: 12,
  },
  searchWrap: {
    display: "flex",
    alignItems: "center",
    backgroundColor: "var(--hagon-bg)",
    border: "1px solid var(--hagon-border)",
    borderRadius: 6,
    padding: "0 12px",
  },
  searchInput: {
    backgroundColor: "transparent",
    border: "none",
    color: "var(--hagon-text-pure)",
    padding: "9px 10px",
    fontSize: 13,
    outline: "none",
    width: "100%",
  },
  filterGroup: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 12,
    borderTop: "1px solid var(--hagon-border)",
    paddingTop: 10,
  },
  filterItem: {
    display: "flex",
    alignItems: "center",
    gap: 8,
  },
  filterLabel: {
    fontSize: 11,
    fontWeight: 700,
    color: "var(--hagon-text-dark)",
  },
  select: {
    backgroundColor: "var(--hagon-bg)",
    border: "1px solid var(--hagon-border)",
    color: "var(--hagon-text-pure)",
    borderRadius: 6,
    padding: "6px 10px",
    fontSize: 12,
    outline: "none",
  },
  btnPillGroup: {
    display: "flex",
    gap: 6,
  },
  btnPill: {
    backgroundColor: "var(--hagon-surface-2)",
    border: "1px solid var(--hagon-border)",
    color: "var(--hagon-text-muted)",
    padding: "5px 12px",
    borderRadius: 4,
    fontSize: 11.5,
    fontWeight: 600,
    cursor: "pointer",
  },
  btnPillActive: {
    backgroundColor: "var(--hagon-primary)",
    color: "#fff",
    borderColor: "var(--hagon-primary-hover)",
    fontWeight: 700,
  },
  tableCard: {
    backgroundColor: "var(--hagon-surface-1)",
    border: "1px solid var(--hagon-border)",
    borderRadius: 8,
    overflow: "hidden",
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    fontSize: 12.5,
  },
  tableHeadRow: {
    backgroundColor: "var(--hagon-surface-2)",
    borderBottom: "1px solid var(--hagon-border)",
  },
  th: {
    textAlign: "left",
    padding: "10px 14px",
    color: "var(--hagon-text-muted)",
    fontSize: 11,
    fontWeight: 800,
    letterSpacing: "0.04em",
  },
  tableRow: {
    borderBottom: "1px solid var(--hagon-border)",
  },
  td: {
    padding: "10px 14px",
    color: "var(--hagon-text-main)",
  },
  skuText: {
    fontFamily: "'JetBrains Mono', monospace",
    fontWeight: 800,
    color: "var(--hagon-text-pure)",
    fontSize: 12,
  },
  barcodeText: {
    fontSize: 10.5,
    color: "var(--hagon-text-dark)",
    fontFamily: "'JetBrains Mono', monospace",
  },
  prodName: {
    fontWeight: 700,
    color: "var(--hagon-text-pure)",
  },
  unitText: {
    fontSize: 10.5,
    color: "var(--hagon-text-dark)",
  },
  catBadge: {
    backgroundColor: "var(--hagon-surface-2)",
    border: "1px solid var(--hagon-border)",
    padding: "2px 7px",
    borderRadius: 4,
    fontSize: 10.5,
    color: "var(--hagon-text-muted)",
    fontWeight: 600,
  },
  statusGood: {
    backgroundColor: "rgba(34, 197, 94, 0.12)",
    color: "#4ade80",
    padding: "2px 7px",
    borderRadius: 4,
    fontSize: 10.5,
    fontWeight: 700,
  },
  statusLow: {
    backgroundColor: "rgba(234, 179, 8, 0.12)",
    color: "#facc15",
    padding: "2px 7px",
    borderRadius: 4,
    fontSize: 10.5,
    fontWeight: 700,
  },
  statusPending: {
    backgroundColor: "rgba(251, 191, 36, 0.12)",
    color: "#fbbf24",
    padding: "2px 7px",
    borderRadius: 4,
    fontSize: 10.5,
    fontWeight: 700,
  },
  statusOut: {
    backgroundColor: "rgba(239, 68, 68, 0.15)",
    color: "#ef4444",
    padding: "2px 7px",
    borderRadius: 4,
    fontSize: 10.5,
    fontWeight: 700,
  },
  statusInactive: {
    backgroundColor: "var(--hagon-surface-2)",
    color: "var(--hagon-text-dark)",
    padding: "2px 7px",
    borderRadius: 4,
    fontSize: 10.5,
  },
  actionRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 6,
  },
  actionBtnStock: {
    display: "flex",
    alignItems: "center",
    gap: 4,
    backgroundColor: "var(--hagon-primary-soft)",
    border: "1px solid var(--hagon-border-strong)",
    color: "var(--hagon-primary)",
    padding: "4px 8px",
    borderRadius: 4,
    fontSize: 11,
    fontWeight: 700,
    cursor: "pointer",
  },
  actionBtnEdit: {
    backgroundColor: "var(--hagon-surface-2)",
    border: "1px solid var(--hagon-border)",
    color: "var(--hagon-text-pure)",
    width: 28,
    height: 28,
    borderRadius: 4,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
  },
  actionBtnDeact: {
    backgroundColor: "rgba(239, 68, 68, 0.15)",
    border: "1px solid rgba(239, 68, 68, 0.3)",
    color: "#ef4444",
    width: 28,
    height: 28,
    borderRadius: 4,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
  },
  loadingWrap: {
    padding: 40,
    textAlign: "center",
    color: "var(--hagon-text-dark)",
  },
  emptyWrap: {
    padding: 60,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
  },
};
