import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Product, Sale } from "@/types";
import { DataService } from "@/api/dataService";
import { formatMoney } from "@/hooks/money";
import ReceiptModal from "@/components/ReceiptModal";
import StockAdjustmentModal from "@/components/StockAdjustmentModal";
import {
  TrendingUp,
  Receipt,
  AlertTriangle,
  Package,
  ShoppingCart,
  ArrowRight,
  Clock,
  Layers,
} from "lucide-react";

export default function Dashboard() {
  const navigate = useNavigate();
  const [products, setProducts] = useState<Product[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [loading, setLoading] = useState(true);

  // Modals
  const [viewSale, setViewSale] = useState<Sale | null>(null);
  const [adjustProductId, setAdjustProductId] = useState<string | null>(null);

  useEffect(() => {
    loadDashboard();
  }, []);

  async function loadDashboard() {
    setLoading(true);
    const [pList, sList] = await Promise.all([
      DataService.getProducts(true),
      DataService.getSales(),
    ]);
    setProducts(pList);
    setSales(sList);
    setLoading(false);
  }

  // Today's metrics
  const todayStr = new Date().toDateString();
  const todaysSales = sales.filter(
    (s) =>
      new Date(s.created_at).toDateString() === todayStr &&
      s.status === "completed"
  );
  const todaysRevenueCents = todaysSales.reduce((sum, s) => sum + s.total_cents, 0);
  const activeProducts = products.filter((p) => p.active);
  const lowStock = activeProducts.filter(
    (p) => p.stock_qty <= p.reorder_level
  );

  if (loading) {
    return (
      <div style={styles.container}>
        <div style={{ color: "#94a3b8", padding: 40, textAlign: "center" }}>Loading dashboard insights...</div>
      </div>
    );
  }

  return (
    <div style={styles.container}>
      {/* Top Welcome */}
      <div style={styles.topHeader}>
        <div>
          <h1 style={styles.pageTitle}>Executive Business Dashboard</h1>
          <div style={styles.pageSubtitle}>
            Live operational summary, today's sales velocity, and inventory alerts
          </div>
        </div>

        <button
          style={styles.openTillBtn}
          onClick={() => navigate("/")}
        >
          <ShoppingCart size={16} />
          <span>Launch POS Till</span>
        </button>
      </div>

      {/* KPI Cards */}
      <div style={styles.kpiGrid}>
        <div style={styles.kpiCard}>
          <div style={styles.kpiHeader}>
            <span style={styles.kpiLabel}>TODAY'S REVENUE</span>
            <TrendingUp size={16} color="#10b981" />
          </div>
          <div style={styles.kpiValue}>{formatMoney(todaysRevenueCents)}</div>
          <div style={styles.kpiSub}>{todaysSales.length} completed transactions today</div>
        </div>

        <div style={styles.kpiCard}>
          <div style={styles.kpiHeader}>
            <span style={styles.kpiLabel}>ACTIVE PRODUCTS</span>
            <Package size={16} color="#3b82f6" />
          </div>
          <div style={{ ...styles.kpiValue, color: "#60a5fa" }}>
            {activeProducts.length}
          </div>
          <div style={styles.kpiSub}>Catalog items live in till</div>
        </div>

        <div style={styles.kpiCard}>
          <div style={styles.kpiHeader}>
            <span style={styles.kpiLabel}>NEEDS RESTOCKING</span>
            <AlertTriangle size={16} color={lowStock.length > 0 ? "#f59e0b" : "#94a3b8"} />
          </div>
          <div style={{ ...styles.kpiValue, color: lowStock.length > 0 ? "#fbbf24" : "#94a3b8" }}>
            {lowStock.length}
          </div>
          <div style={styles.kpiSub}>Below reorder threshold</div>
        </div>

        <div style={styles.kpiCard}>
          <div style={styles.kpiHeader}>
            <span style={styles.kpiLabel}>ALL TRANSACTIONS</span>
            <Receipt size={16} color="#8b5cf6" />
          </div>
          <div style={{ ...styles.kpiValue, color: "#c084fc" }}>
            {sales.length}
          </div>
          <div style={styles.kpiSub}>Historical records recorded</div>
        </div>
      </div>

      {/* Main Two-column Grid */}
      <div style={styles.mainCols}>
        {/* Left Column: Needs Restocking Table */}
        <div style={styles.panelCard}>
          <div style={styles.panelHeader}>
            <div>
              <div style={styles.panelTitle}>Needs Immediate Restocking</div>
              <div style={styles.panelSub}>Items currently at or below minimum threshold</div>
            </div>
            <Link to="/stock" style={styles.panelLink}>
              View All Stock <ArrowRight size={13} />
            </Link>
          </div>

          {lowStock.length === 0 ? (
            <div style={styles.emptyNotice}>
              All inventory levels are currently healthy!
            </div>
          ) : (
            <table style={styles.table}>
              <thead>
                <tr style={styles.tableHeadRow}>
                  <th style={styles.th}>Product</th>
                  <th style={styles.th}>SKU</th>
                  <th style={{ ...styles.th, textAlign: "center" }}>Stock</th>
                  <th style={{ ...styles.th, textAlign: "center" }}>Reorder Level</th>
                  <th style={{ ...styles.th, textAlign: "right" }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {lowStock.slice(0, 6).map((p) => (
                  <tr key={p.id} style={styles.tableRow}>
                    <td style={styles.td}>
                      <span style={{ fontWeight: 600, color: "#f8fafc" }}>{p.name}</span>
                    </td>
                    <td style={styles.td}>
                      <span style={styles.skuText}>{p.sku}</span>
                    </td>
                    <td style={{ ...styles.td, textAlign: "center" }}>
                      <span
                        style={{
                          fontWeight: 700,
                          color: p.stock_qty <= 0 ? "#f87171" : "#fbbf24",
                        }}
                      >
                        {p.stock_qty} {p.unit || "pcs"}
                      </span>
                    </td>
                    <td style={{ ...styles.td, textAlign: "center", color: "#64748b" }}>
                      {p.reorder_level}
                    </td>
                    <td style={{ ...styles.td, textAlign: "right" }}>
                      <button
                        style={styles.restockMiniBtn}
                        onClick={() => setAdjustProductId(p.id)}
                      >
                        <Layers size={12} /> Restock
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Right Column: Recent Sales Activity */}
        <div style={styles.panelCard}>
          <div style={styles.panelHeader}>
            <div>
              <div style={styles.panelTitle}>Recent Sales Stream</div>
              <div style={styles.panelSub}>Latest customer transactions</div>
            </div>
            <Link to="/invoices" style={styles.panelLink}>
              All Invoices <ArrowRight size={13} />
            </Link>
          </div>

          <div style={styles.streamList}>
            {sales.slice(0, 5).map((sale) => (
              <div key={sale.id} style={styles.streamItem}>
                <div style={styles.streamLeft}>
                  <div style={styles.streamReceipt}>{sale.receipt_no}</div>
                  <div style={styles.streamMeta}>
                    <Clock size={11} style={{ marginRight: 4 }} />
                    {new Date(sale.created_at).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                    {" · "}
                    {sale.cashier_name || "Cashier"}
                  </div>
                </div>

                <div style={styles.streamRight}>
                  <div style={styles.streamTotal}>{formatMoney(sale.total_cents)}</div>
                  <button
                    style={styles.viewMiniBtn}
                    onClick={() => setViewSale(sale)}
                  >
                    View
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Modals */}
      {viewSale && (
        <ReceiptModal
          sale={viewSale}
          onClose={() => setViewSale(null)}
        />
      )}

      {adjustProductId && (
        <StockAdjustmentModal
          products={products.filter((p) => p.active)}
          initialProductId={adjustProductId}
          onClose={() => setAdjustProductId(null)}
          onAdjust={async (pid, delta, reason) => {
            await DataService.adjustStock(pid, delta, reason);
            loadDashboard();
          }}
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
    gap: 24,
    backgroundColor: "#09090b",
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
    color: "#f4f4f5",
    letterSpacing: "0.02em",
  },
  pageSubtitle: {
    fontSize: 12.5,
    color: "#71717a",
    marginTop: 2,
  },
  openTillBtn: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#dc2626",
    color: "#fff",
    border: "1px solid #ef4444",
    padding: "9px 18px",
    borderRadius: 6,
    fontSize: 13,
    fontWeight: 800,
    boxShadow: "0 4px 14px rgba(220, 38, 38, 0.4)",
    cursor: "pointer",
  },
  kpiGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(4, 1fr)",
    gap: 16,
  },
  kpiCard: {
    backgroundColor: "#121215",
    border: "1px solid #27272a",
    borderRadius: 8,
    padding: "16px 18px",
    display: "flex",
    flexDirection: "column",
    gap: 4,
  },
  kpiHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  },
  kpiLabel: {
    fontSize: 10.5,
    fontWeight: 800,
    color: "#71717a",
    letterSpacing: "0.06em",
  },
  kpiValue: {
    fontSize: 24,
    fontWeight: 900,
    color: "#f4f4f5",
    fontFamily: "'JetBrains Mono', monospace",
  },
  kpiSub: {
    fontSize: 11.5,
    color: "#a1a1aa",
  },
  mainCols: {
    display: "grid",
    gridTemplateColumns: "1.2fr 0.8fr",
    gap: 20,
  },
  panelCard: {
    backgroundColor: "#121215",
    border: "1px solid #27272a",
    borderRadius: 8,
    padding: 18,
    display: "flex",
    flexDirection: "column",
  },
  panelHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 16,
  },
  panelTitle: {
    fontSize: 14.5,
    fontWeight: 800,
    color: "#f4f4f5",
    letterSpacing: "0.02em",
  },
  panelSub: {
    fontSize: 11.5,
    color: "#71717a",
    marginTop: 2,
  },
  panelLink: {
    display: "flex",
    alignItems: "center",
    gap: 4,
    fontSize: 12,
    fontWeight: 700,
    color: "#ef4444",
    textDecoration: "none",
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    fontSize: 12.5,
  },
  tableHeadRow: {
    backgroundColor: "#18181b",
    borderBottom: "1px solid #27272a",
  },
  th: {
    textAlign: "left",
    padding: "8px 10px",
    color: "#a1a1aa",
    fontSize: 10.5,
    fontWeight: 800,
    letterSpacing: "0.05em",
  },
  tableRow: {
    borderBottom: "1px solid #27272a",
  },
  td: {
    padding: "9px 10px",
    color: "#e4e4e7",
  },
  skuText: {
    fontFamily: "'JetBrains Mono', monospace",
    fontSize: 10.5,
    color: "#71717a",
    fontWeight: 700,
  },
  restockMiniBtn: {
    display: "inline-flex",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(220, 38, 38, 0.15)",
    border: "1px solid rgba(220, 38, 38, 0.3)",
    color: "#ef4444",
    padding: "4px 8px",
    borderRadius: 4,
    fontSize: 11,
    fontWeight: 700,
    cursor: "pointer",
  },
  emptyNotice: {
    padding: "24px 0",
    textAlign: "center",
    color: "#71717a",
    fontSize: 12.5,
  },
  streamList: {
    display: "flex",
    flexDirection: "column",
    gap: 8,
  },
  streamItem: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "10px 12px",
    backgroundColor: "#18181b",
    borderRadius: 6,
    border: "1px solid #27272a",
  },
  streamLeft: {
    display: "flex",
    flexDirection: "column",
    gap: 2,
  },
  streamReceipt: {
    fontSize: 12,
    fontWeight: 800,
    color: "#f4f4f5",
    fontFamily: "'JetBrains Mono', monospace",
  },
  streamMeta: {
    display: "flex",
    alignItems: "center",
    fontSize: 10.5,
    color: "#71717a",
  },
  streamRight: {
    display: "flex",
    alignItems: "center",
    gap: 10,
  },
  streamTotal: {
    fontSize: 12.5,
    fontWeight: 800,
    color: "#f4f4f5",
    fontFamily: "'JetBrains Mono', monospace",
  },
  viewMiniBtn: {
    backgroundColor: "#27272a",
    color: "#f4f4f5",
    border: "1px solid #3f3f46",
    padding: "4px 8px",
    borderRadius: 4,
    fontSize: 11,
    fontWeight: 700,
    cursor: "pointer",
  },
};
