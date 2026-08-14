"use client";

import { useEffect, useState } from "react";
import AdminShell from "@/components/AdminShell";
import { api } from "@/lib/api";
import { formatMoney } from "@/lib/money";
import { Product, Sale } from "@/types";

export default function DashboardPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [loading, setLoading] = useState(true);

useEffect(() => {
  async function loadDashboard() {
    try {
      const [productsRes, salesRes] = await Promise.all([
        api.get<Product[]>("/products?all=true"),
        api.get<Sale[]>("/sales"),
      ]);

      setProducts(productsRes.data);
      setSales(salesRes.data);
    } catch (err: any) {
      console.error("DASHBOARD API ERROR:", err);
      console.error("STATUS:", err.response?.status);
      console.error("DATA:", err.response?.data);
      console.error("URL:", err.config?.url);
    } finally {
      setLoading(false);
    }
  }

  loadDashboard();
}, []);

  const today = new Date().toDateString();
  const todaysSales = sales.filter(
    (s) => new Date(s.created_at).toDateString() === today && s.status === "completed"
  );
  const todaysTotal = todaysSales.reduce((sum, s) => sum + s.total_cents, 0);
  const lowStock = products.filter((p) => p.active && p.stock_qty <= p.reorder_level);

  return (
    <AdminShell>
      <h1 style={styles.heading}>Dashboard</h1>

      {loading ? (
        <p>Loading...</p>
      ) : (
        <>
          <div style={styles.statsRow}>
            <div style={styles.statCard}>
              <span style={styles.statLabel}>Today's sales</span>
              <span style={styles.statValue}>{formatMoney(todaysTotal)}</span>
              <span style={styles.statSub}>{todaysSales.length} transactions</span>
            </div>
            <div style={styles.statCard}>
              <span style={styles.statLabel}>Active products</span>
              <span style={styles.statValue}>{products.filter((p) => p.active).length}</span>
            </div>
            <div style={styles.statCard}>
              <span style={styles.statLabel}>Low stock items</span>
              <span style={{ ...styles.statValue, color: lowStock.length ? "#dc2626" : "#0f172a" }}>
                {lowStock.length}
              </span>
            </div>
          </div>

          {lowStock.length > 0 && (
            <div style={styles.panel}>
              <h2 style={styles.panelTitle}>Needs restocking</h2>
              <table>
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Stock</th>
                    <th>Reorder level</th>
                  </tr>
                </thead>
                <tbody>
                  {lowStock.map((p) => (
                    <tr key={p.id}>
                      <td>{p.name}</td>
                      <td>{p.stock_qty}</td>
                      <td>{p.reorder_level}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </AdminShell>
  );
}

const styles: Record<string, React.CSSProperties> = {
  heading: { marginTop: 0 },
  statsRow: { display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16, marginBottom: 24 },
  statCard: {
    background: "#fff",
    borderRadius: 12,
    padding: 20,
    display: "flex",
    flexDirection: "column",
    gap: 4,
  },
  statLabel: { fontSize: 12, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.03em" },
  statValue: { fontSize: 26, fontWeight: 700 },
  statSub: { fontSize: 12, color: "#94a3b8" },
  panel: { background: "#fff", borderRadius: 12, padding: 20 },
  panelTitle: { marginTop: 0, fontSize: 15 },
};
