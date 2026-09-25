import React, { useEffect, useState } from "react";
import { Category, Product } from "@/types";
import { DataService } from "@/api/dataService";
import { formatMoney } from "@/hooks/money";
import ProductModal from "@/components/ProductModal";
import StockAdjustmentModal from "@/components/StockAdjustmentModal";
import CategoryModal from "@/components/CategoryModal";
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

export default function StockMonitoring() {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [stockStatusFilter, setStockStatusFilter] = useState<"all" | "low" | "out" | "inactive">("all");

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
    const [pList, cList] = await Promise.all([
      DataService.getProducts(true), // all including inactive
      DataService.getCategories(),
    ]);
    setProducts(pList);
    setCategories(cList);
    setLoading(false);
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

  // Handlers
  const handleSaveProduct = async (data: Omit<Product, "id">, id?: string) => {
    if (id) {
      await DataService.updateProduct(id, data);
    } else {
      await DataService.createProduct(data);
    }
    loadData();
  };

  const handleDeactivate = async (id: string, name: string) => {
    if (!confirm(`Are you sure you want to deactivate "${name}"? It will be hidden from the cashier checkout screen.`)) {
      return;
    }
    await DataService.deactivateProduct(id);
    loadData();
  };

  const handleAdjustStock = async (
    productId: string,
    delta: number,
    reason: "restock" | "adjustment"
  ) => {
    await DataService.adjustStock(productId, delta, reason);
    loadData();
  };

  const handleCreateCategory = async (name: string) => {
    await DataService.createCategory(name);
    loadData();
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
          <button
            style={styles.btnSecondary}
            onClick={() => setShowCategoryModal(true)}
          >
            <Tag size={15} />
            <span>Categories</span>
          </button>

          <button
            style={styles.btnSecondary}
            onClick={() => {
              setAdjustProductId(undefined);
              setShowAdjustModal(true);
            }}
          >
            <Layers size={15} />
            <span>Adjust Stock</span>
          </button>

          <button
            style={styles.btnPrimary}
            onClick={() => {
              setEditingProduct(null);
              setShowProductModal(true);
            }}
          >
            <Plus size={16} />
            <span>Add Product</span>
          </button>
        </div>
      </div>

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
          <div style={{ ...styles.kpiValue, color: lowStockItems.length > 0 ? "#fbbf24" : "#94a3b8" }}>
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
          <div style={{ ...styles.kpiValue, color: outOfStockItems.length > 0 ? "#f87171" : "#94a3b8" }}>
            {outOfStockItems.length}
          </div>
          <div style={styles.kpiSub}>Immediate restock required</div>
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
          <Search size={16} color="#94a3b8" />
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
            <Boxes size={40} color="#475569" />
            <p style={{ marginTop: 10, color: "#94a3b8" }}>No products matched your search or filters.</p>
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

                    <td style={{ ...styles.td, textAlign: "right", color: "#94a3b8" }}>
                      {formatMoney(p.cost_cents)}
                    </td>

                    <td style={{ ...styles.td, textAlign: "right", fontWeight: 700, color: "#f8fafc" }}>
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

                    <td style={{ ...styles.td, textAlign: "center", color: "#64748b" }}>
                      {p.reorder_level}
                    </td>

                    <td style={{ ...styles.td, textAlign: "center" }}>
                      {!p.active ? (
                        <span style={styles.statusInactive}>Inactive</span>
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
                        <button
                          style={styles.actionBtnStock}
                          onClick={() => {
                            setAdjustProductId(p.id);
                            setShowAdjustModal(true);
                          }}
                          title="Adjust Stock / Restock"
                        >
                          <Layers size={13} />
                          <span>Restock</span>
                        </button>

                        <button
                          style={styles.actionBtnEdit}
                          onClick={() => {
                            setEditingProduct(p);
                            setShowProductModal(true);
                          }}
                          title="Edit Product"
                        >
                          <Edit size={14} />
                        </button>

                        {p.active && (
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
  },
  topHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  },
  pageTitle: {
    fontSize: 22,
    fontWeight: 800,
    color: "#f8fafc",
  },
  pageSubtitle: {
    fontSize: 13,
    color: "#94a3b8",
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
    backgroundColor: "#2563eb",
    color: "#fff",
    padding: "9px 16px",
    borderRadius: 8,
    fontSize: 13,
    fontWeight: 600,
  },
  btnSecondary: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#161f30",
    border: "1px solid #28374f",
    color: "#e2e8f0",
    padding: "9px 14px",
    borderRadius: 8,
    fontSize: 13,
    fontWeight: 500,
  },
  kpiGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(4, 1fr)",
    gap: 16,
  },
  kpiCard: {
    backgroundColor: "#141c2c",
    border: "1px solid #1e293b",
    borderRadius: 12,
    padding: "18px 20px",
    display: "flex",
    flexDirection: "column",
    gap: 4,
  },
  kpiCardActive: {
    borderColor: "#3b82f6",
    backgroundColor: "#182236",
  },
  kpiLabel: {
    fontSize: 11,
    fontWeight: 700,
    color: "#64748b",
    letterSpacing: "0.05em",
  },
  kpiValue: {
    fontSize: 24,
    fontWeight: 800,
    color: "#34d399",
    fontFamily: "'JetBrains Mono', monospace",
  },
  kpiSub: {
    fontSize: 12,
    color: "#94a3b8",
  },
  alertBanner: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    background: "rgba(245, 158, 11, 0.12)",
    border: "1px solid rgba(245, 158, 11, 0.3)",
    borderRadius: 10,
    padding: "12px 18px",
    color: "#fcd34d",
    fontSize: 13,
  },
  bannerActionBtn: {
    backgroundColor: "#f59e0b",
    color: "#000",
    fontWeight: 700,
    padding: "6px 12px",
    borderRadius: 6,
    fontSize: 12,
  },
  filterCard: {
    backgroundColor: "#141c2c",
    border: "1px solid #1e293b",
    borderRadius: 12,
    padding: 16,
    display: "flex",
    flexDirection: "column",
    gap: 12,
  },
  searchWrap: {
    display: "flex",
    alignItems: "center",
    backgroundColor: "#0b0f17",
    border: "1px solid #233148",
    borderRadius: 8,
    padding: "0 12px",
  },
  searchInput: {
    backgroundColor: "transparent",
    border: "none",
    color: "#f8fafc",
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
    borderTop: "1px solid #1c2638",
    paddingTop: 10,
  },
  filterItem: {
    display: "flex",
    alignItems: "center",
    gap: 8,
  },
  filterLabel: {
    fontSize: 12,
    fontWeight: 600,
    color: "#64748b",
  },
  select: {
    backgroundColor: "#0b0f17",
    border: "1px solid #28374f",
    color: "#f8fafc",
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
    backgroundColor: "#162032",
    border: "1px solid #28374f",
    color: "#94a3b8",
    padding: "6px 12px",
    borderRadius: 6,
    fontSize: 12,
    fontWeight: 500,
  },
  btnPillActive: {
    backgroundColor: "#2563eb",
    color: "#fff",
    borderColor: "#3b82f6",
    fontWeight: 600,
  },
  tableCard: {
    backgroundColor: "#141c2c",
    border: "1px solid #1e293b",
    borderRadius: 12,
    overflow: "hidden",
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    fontSize: 13,
  },
  tableHeadRow: {
    backgroundColor: "#162032",
    borderBottom: "1px solid #1e293b",
  },
  th: {
    textAlign: "left",
    padding: "12px 14px",
    color: "#94a3b8",
    fontSize: 12,
    fontWeight: 700,
  },
  tableRow: {
    borderBottom: "1px solid #192336",
  },
  td: {
    padding: "12px 14px",
    color: "#cbd5e1",
  },
  skuText: {
    fontFamily: "'JetBrains Mono', monospace",
    fontWeight: 700,
    color: "#f1f5f9",
    fontSize: 12.5,
  },
  barcodeText: {
    fontSize: 11,
    color: "#64748b",
    fontFamily: "'JetBrains Mono', monospace",
  },
  prodName: {
    fontWeight: 600,
    color: "#f8fafc",
  },
  unitText: {
    fontSize: 11,
    color: "#64748b",
  },
  catBadge: {
    backgroundColor: "#162032",
    border: "1px solid #28374f",
    padding: "2px 8px",
    borderRadius: 4,
    fontSize: 11,
    color: "#94a3b8",
  },
  statusGood: {
    backgroundColor: "rgba(16, 185, 129, 0.15)",
    color: "#34d399",
    padding: "3px 8px",
    borderRadius: 6,
    fontSize: 11,
    fontWeight: 600,
  },
  statusLow: {
    backgroundColor: "rgba(245, 158, 11, 0.15)",
    color: "#fbbf24",
    padding: "3px 8px",
    borderRadius: 6,
    fontSize: 11,
    fontWeight: 600,
  },
  statusOut: {
    backgroundColor: "rgba(239, 68, 68, 0.15)",
    color: "#f87171",
    padding: "3px 8px",
    borderRadius: 6,
    fontSize: 11,
    fontWeight: 600,
  },
  statusInactive: {
    backgroundColor: "#1e293b",
    color: "#64748b",
    padding: "3px 8px",
    borderRadius: 6,
    fontSize: 11,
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
    backgroundColor: "rgba(16, 185, 129, 0.15)",
    border: "1px solid rgba(16, 185, 129, 0.3)",
    color: "#34d399",
    padding: "5px 9px",
    borderRadius: 6,
    fontSize: 11.5,
    fontWeight: 600,
  },
  actionBtnEdit: {
    backgroundColor: "#1e293b",
    color: "#cbd5e1",
    width: 28,
    height: 28,
    borderRadius: 6,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  actionBtnDeact: {
    backgroundColor: "rgba(239, 68, 68, 0.15)",
    color: "#ef4444",
    width: 28,
    height: 28,
    borderRadius: 6,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  loadingWrap: {
    padding: 40,
    textAlign: "center",
    color: "#94a3b8",
  },
  emptyWrap: {
    padding: 60,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
  },
};
