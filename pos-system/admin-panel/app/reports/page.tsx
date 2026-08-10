"use client";

import { useEffect, useState } from "react";
import AdminShell from "@/components/AdminShell";
import { api } from "@/lib/api";
import { formatMoney } from "@/lib/money";
import { Sale } from "@/types";

export default function ReportsPage() {
  const [sales, setSales] = useState<Sale[]>([]);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadSales();
  }, []);

  async function loadSales() {
    setLoading(true);
    const params: Record<string, string> = {};
    if (from) params.from = from;
    if (to) params.to = to;
    const res = await api.get<Sale[]>("/sales", { params });
    setSales(res.data);
    setLoading(false);
  }

  async function handleVoid(id: string) {
    if (!confirm("Void this sale? Stock will be restored.")) return;
    await api.post(`/sales/${id}/void`);
    loadSales();
  }

  const total = sales
    .filter((s) => s.status === "completed")
    .reduce((sum, s) => sum + s.total_cents, 0);

  return (
    <AdminShell>
      <h1 style={styles.heading}>Sales reports</h1>

      <div style={styles.filters}>
        <label style={styles.field}>
          From
          <input style={styles.input} type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label style={styles.field}>
          To
          <input style={styles.input} type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
        <button style={styles.primaryBtn} onClick={loadSales}>Filter</button>
      </div>

      <div style={styles.panel}>
        <div style={styles.summaryRow}>
          <span>Total (completed sales)</span>
          <strong>{formatMoney(total)}</strong>
        </div>

        {loading ? (
          <p>Loading...</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Receipt</th>
                <th>Date</th>
                <th>Payment</th>
                <th>Total</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {sales.map((s) => (
                <tr key={s.id}>
                  <td>{s.receipt_no}</td>
                  <td>{new Date(s.created_at).toLocaleString()}</td>
                  <td style={{ textTransform: "capitalize" }}>{s.payment_method}</td>
                  <td>{formatMoney(s.total_cents)}</td>
                  <td style={{ textTransform: "capitalize" }}>{s.status}</td>
                  <td>
                    {s.status === "completed" && (
                      <button style={styles.linkBtn} onClick={() => handleVoid(s.id)}>
                        Void
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </AdminShell>
  );
}

const styles: Record<string, React.CSSProperties> = {
  heading: { marginTop: 0 },
  filters: { display: "flex", gap: 12, alignItems: "flex-end", marginBottom: 20 },
  field: { display: "flex", flexDirection: "column", gap: 4, fontSize: 13, fontWeight: 600 },
  input: { padding: "9px 10px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 14, fontWeight: 400 },
  primaryBtn: { padding: "10px 16px", borderRadius: 8, border: "none", background: "#0f172a", color: "#fff", fontWeight: 600, cursor: "pointer", height: 38 },
  panel: { background: "#fff", borderRadius: 12, padding: 20 },
  summaryRow: { display: "flex", justifyContent: "space-between", fontSize: 15, marginBottom: 16 },
  linkBtn: { border: "none", background: "none", color: "#dc2626", cursor: "pointer", fontSize: 13, textDecoration: "underline", padding: 0 },
};
