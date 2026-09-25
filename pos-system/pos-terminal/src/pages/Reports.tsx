import React, { useEffect, useState } from "react";
import { Product, Sale, StockValuationRow } from "@/types";
import { DataService } from "@/api/dataService";
import { formatMoney } from "@/hooks/money";
import {
  Layers,
  Banknote,
  Smartphone,
  CreditCard,
} from "lucide-react";

export default function Reports() {
  const [sales, setSales] = useState<Sale[]>([]);
  const [valuationRows, setValuationRows] = useState<StockValuationRow[]>([]);
  const [loading, setLoading] = useState(true);

  // Range
  const [range, setRange] = useState<"today" | "7days" | "30days" | "all">("30days");

  useEffect(() => {
    loadReports();
  }, [range]);

  async function loadReports() {
    setLoading(true);
    let from: string | undefined;
    const now = new Date();
    if (range === "today") {
      from = now.toISOString().slice(0, 10);
    } else if (range === "7days") {
      from = new Date(now.getTime() - 7 * 86400000).toISOString().slice(0, 10);
    } else if (range === "30days") {
      from = new Date(now.getTime() - 30 * 86400000).toISOString().slice(0, 10);
    }

    const [sList, valList] = await Promise.all([
      DataService.getSales(from),
      DataService.getStockValuation(),
    ]);

    setSales(sList);
    setValuationRows(valList);
    setLoading(false);
  }

  // Payment Breakdown
  const completedSales = sales.filter((s) => s.status === "completed");
  const totalRevenue = completedSales.reduce((sum, s) => sum + s.total_cents, 0);

  const cashTotal = completedSales
    .filter((s) => s.payment_method === "cash")
    .reduce((sum, s) => sum + s.total_cents, 0);

  const mpesaTotal = completedSales
    .filter((s) => s.payment_method === "mpesa")
    .reduce((sum, s) => sum + s.total_cents, 0);

  const cardTotal = completedSales
    .filter((s) => s.payment_method === "card")
    .reduce((sum, s) => sum + s.total_cents, 0);

  const otherTotal = completedSales
    .filter((s) => s.payment_method === "other")
    .reduce((sum, s) => sum + s.total_cents, 0);

  // Top products sold
  const productSalesMap = new Map<string, { name: string; qty: number; revenue: number }>();
  completedSales.forEach((s) => {
    (s.items || []).forEach((it) => {
      const cur = productSalesMap.get(it.product_name) || {
        name: it.product_name,
        qty: 0,
        revenue: 0,
      };
      cur.qty += it.quantity;
      cur.revenue += it.line_total_cents;
      productSalesMap.set(it.product_name, cur);
    });
  });

  const topProducts = Array.from(productSalesMap.values())
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 5);

  const totalValuation = valuationRows.reduce(
    (sum, r) => sum + r.valuation_cents,
    0
  );

  if (loading) {
    return (
      <div style={styles.container}>
        <div style={{ padding: 40, textAlign: "center", color: "#94a3b8" }}>Loading reports & analytics...</div>
      </div>
    );
  }

  return (
    <div style={styles.container}>
      {/* Top Header */}
      <div style={styles.topHeader}>
        <div>
          <h1 style={styles.pageTitle}>Reports &amp; Financial Analytics</h1>
          <div style={styles.pageSubtitle}>
            Revenue breakdowns, payment method distributions, and category stock valuations
          </div>
        </div>

        {/* Date preset selector */}
        <div style={styles.rangeSelector}>
          {[
            { id: "today", label: "Today" },
            { id: "7days", label: "Past 7 Days" },
            { id: "30days", label: "Past 30 Days" },
            { id: "all", label: "All Time" },
          ].map((r) => (
            <button
              key={r.id}
              style={{
                ...styles.rangeBtn,
                ...(range === r.id ? styles.rangeBtnActive : {}),
              }}
              onClick={() => setRange(r.id as any)}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {/* KPI Cards */}
      <div style={styles.kpiGrid}>
        <div style={styles.kpiCard}>
          <div style={styles.kpiLabel}>GROSS SALES REVENUE</div>
          <div style={styles.kpiValue}>{formatMoney(totalRevenue)}</div>
          <div style={styles.kpiSub}>{completedSales.length} paid transactions</div>
        </div>

        <div style={styles.kpiCard}>
          <div style={styles.kpiLabel}>TOTAL INVENTORY ASSET VALUE</div>
          <div style={{ ...styles.kpiValue, color: "#60a5fa" }}>
            {formatMoney(totalValuation)}
          </div>
          <div style={styles.kpiSub}>Valuation across all warehouses</div>
        </div>

        <div style={styles.kpiCard}>
          <div style={styles.kpiLabel}>AVERAGE TRANSACTION</div>
          <div style={styles.kpiValue}>
            {formatMoney(
              completedSales.length > 0 ? Math.round(totalRevenue / completedSales.length) : 0
            )}
          </div>
          <div style={styles.kpiSub}>Average customer spend</div>
        </div>

        <div style={styles.kpiCard}>
          <div style={styles.kpiLabel}>PAYMENT LEADER</div>
          <div style={{ ...styles.kpiValue, color: "#34d399", fontSize: 20 }}>
            {mpesaTotal >= cashTotal ? "M-Pesa Mobile" : "Cash Register"}
          </div>
          <div style={styles.kpiSub}>Highest volume method</div>
        </div>
      </div>

      {/* Payment Method Breakdown */}
      <div style={styles.panelCard}>
        <div style={styles.panelHeader}>
          <div style={{ fontWeight: 700, fontSize: 16, color: "#f8fafc" }}>
            Revenue by Payment Method
          </div>
          <div style={{ fontSize: 12, color: "#64748b" }}>
            Distribution across checkout channels
          </div>
        </div>

        <div style={styles.paymentMethodsGrid}>
          {/* Cash */}
          <div style={styles.methodBox}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
              <Banknote size={18} color="#34d399" />
              <span style={{ fontWeight: 600, color: "#e2e8f0" }}>Cash Till</span>
            </div>
            <div style={styles.methodAmount}>{formatMoney(cashTotal)}</div>
            <div style={styles.methodPct}>
              {totalRevenue > 0 ? Math.round((cashTotal / totalRevenue) * 100) : 0}% of revenue
            </div>
          </div>

          {/* M-Pesa */}
          <div style={styles.methodBox}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
              <Smartphone size={18} color="#60a5fa" />
              <span style={{ fontWeight: 600, color: "#e2e8f0" }}>M-Pesa Mobile</span>
            </div>
            <div style={styles.methodAmount}>{formatMoney(mpesaTotal)}</div>
            <div style={styles.methodPct}>
              {totalRevenue > 0 ? Math.round((mpesaTotal / totalRevenue) * 100) : 0}% of revenue
            </div>
          </div>

          {/* Card */}
          <div style={styles.methodBox}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
              <CreditCard size={18} color="#f59e0b" />
              <span style={{ fontWeight: 600, color: "#e2e8f0" }}>Credit &amp; Debit Card</span>
            </div>
            <div style={styles.methodAmount}>{formatMoney(cardTotal)}</div>
            <div style={styles.methodPct}>
              {totalRevenue > 0 ? Math.round((cardTotal / totalRevenue) * 100) : 0}% of revenue
            </div>
          </div>

          {/* Other */}
          <div style={styles.methodBox}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
              <Layers size={18} color="#94a3b8" />
              <span style={{ fontWeight: 600, color: "#e2e8f0" }}>Other / Split</span>
            </div>
            <div style={styles.methodAmount}>{formatMoney(otherTotal)}</div>
            <div style={styles.methodPct}>
              {totalRevenue > 0 ? Math.round((otherTotal / totalRevenue) * 100) : 0}% of revenue
            </div>
          </div>
        </div>
      </div>

      {/* Two columns: Top Products and Stock Valuation */}
      <div style={styles.twoCols}>
        {/* Top selling products */}
        <div style={styles.panelCard}>
          <div style={styles.panelHeader}>
            <div style={{ fontWeight: 700, fontSize: 16, color: "#f8fafc" }}>
              Top Selling Products
            </div>
            <div style={{ fontSize: 12, color: "#64748b" }}>Ranked by total revenue</div>
          </div>

          <table style={styles.table}>
            <thead>
              <tr style={styles.tableHeadRow}>
                <th style={styles.th}>Product Item</th>
                <th style={{ ...styles.th, textAlign: "center" }}>Units Sold</th>
                <th style={{ ...styles.th, textAlign: "right" }}>Total Revenue</th>
              </tr>
            </thead>
            <tbody>
              {topProducts.map((p, idx) => (
                <tr key={idx} style={styles.tableRow}>
                  <td style={styles.td}>
                    <div style={{ fontWeight: 600, color: "#f8fafc" }}>{p.name}</div>
                  </td>
                  <td style={{ ...styles.td, textAlign: "center", fontWeight: 700 }}>
                    {p.qty}
                  </td>
                  <td style={{ ...styles.td, textAlign: "right", fontWeight: 700, color: "#34d399" }}>
                    {formatMoney(p.revenue)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Stock Valuation by Category */}
        <div style={styles.panelCard}>
          <div style={styles.panelHeader}>
            <div style={{ fontWeight: 700, fontSize: 16, color: "#f8fafc" }}>
              Stock Valuation by Category
            </div>
            <div style={{ fontSize: 12, color: "#64748b" }}>Valuation at cost price</div>
          </div>

          <table style={styles.table}>
            <thead>
              <tr style={styles.tableHeadRow}>
                <th style={styles.th}>Category</th>
                <th style={{ ...styles.th, textAlign: "center" }}>Qty on Hand</th>
                <th style={{ ...styles.th, textAlign: "right" }}>Valuation (KES)</th>
              </tr>
            </thead>
            <tbody>
              {valuationRows.map((v, idx) => (
                <tr key={idx} style={styles.tableRow}>
                  <td style={styles.td}>
                    <span style={{ fontWeight: 600, color: "#f8fafc" }}>{v.category_name}</span>
                  </td>
                  <td style={{ ...styles.td, textAlign: "center", color: "#94a3b8" }}>
                    {v.total_quantity}
                  </td>
                  <td style={{ ...styles.td, textAlign: "right", fontWeight: 700, color: "#60a5fa" }}>
                    {formatMoney(v.valuation_cents)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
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
    flexWrap: "wrap",
    gap: 12,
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
  rangeSelector: {
    display: "flex",
    backgroundColor: "#141c2c",
    border: "1px solid #1e293b",
    padding: 3,
    borderRadius: 8,
  },
  rangeBtn: {
    padding: "6px 12px",
    borderRadius: 6,
    background: "transparent",
    color: "#94a3b8",
    fontSize: 12,
    fontWeight: 500,
  },
  rangeBtnActive: {
    backgroundColor: "#2563eb",
    color: "#fff",
    fontWeight: 600,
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
  panelCard: {
    backgroundColor: "#141c2c",
    border: "1px solid #1e293b",
    borderRadius: 12,
    padding: 20,
  },
  panelHeader: {
    marginBottom: 16,
  },
  paymentMethodsGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(4, 1fr)",
    gap: 14,
  },
  methodBox: {
    backgroundColor: "#162032",
    border: "1px solid #233148",
    borderRadius: 10,
    padding: 16,
  },
  methodAmount: {
    fontSize: 18,
    fontWeight: 800,
    color: "#f8fafc",
    fontFamily: "'JetBrains Mono', monospace",
  },
  methodPct: {
    fontSize: 11,
    color: "#94a3b8",
    marginTop: 4,
  },
  twoCols: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: 20,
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
    padding: "10px 12px",
    color: "#94a3b8",
    fontSize: 11,
    fontWeight: 700,
  },
  tableRow: {
    borderBottom: "1px solid #192336",
  },
  td: {
    padding: "10px 12px",
    color: "#cbd5e1",
  },
};
