import React, { useEffect, useState } from "react";
import { isAxiosError } from "axios";
import { Customer } from "@/types";
import { formatMoney } from "@/hooks/money";
import { DataService } from "@/api/dataService";
import { useAuthStore } from "@/store/authStore";
import {
  UserPlus,
  Search,
  Star,
  X,
} from "lucide-react";

export default function Customers() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [showAddModal, setShowAddModal] = useState(false);

  // Form
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [creditLimitStr, setCreditLimitStr] = useState("0");
  const role = useAuthStore((state) => state.user?.role);
  const canSetCreditLimit = role === "admin" || role === "manager";

  useEffect(() => {
    DataService.getCustomers()
      .then(setCustomers)
      .finally(() => setLoading(false));
  }, []);

  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !phone.trim()) return;

    setError(null);
    try {
      const created = await DataService.createCustomer({
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim() || undefined,
        credit_limit_cents: Math.max(0, Math.round((Number(creditLimitStr) || 0) * 100)),
      });
      setCustomers((current) => [created, ...current]);
      setShowAddModal(false);
      setName("");
      setPhone("");
      setEmail("");
    } catch (err) {
      setError(
        isAxiosError<{ error?: string }>(err)
          ? err.response?.data?.error || err.message
          : "Unable to save the customer."
      );
    }
  };

  const filtered = customers.filter((c) => {
    const q = search.toLowerCase();
    return (
      !search ||
      c.name.toLowerCase().includes(q) ||
      c.phone.includes(q) ||
      (c.email && c.email.toLowerCase().includes(q))
    );
  });

  return (
    <div style={styles.container}>
      {/* Header */}
      <div style={styles.topHeader}>
        <div>
          <h1 style={styles.pageTitle}>Customer CRM &amp; Loyalty Rewards</h1>
          <div style={styles.pageSubtitle}>
            Store-scoped customer profiles, contact details, balances, and loyalty points
          </div>
        </div>

        <button style={styles.btnPrimary} onClick={() => setShowAddModal(true)}>
          <UserPlus size={16} />
          <span>Register Customer</span>
        </button>
      </div>

      {/* KPI Cards */}
      <div style={styles.kpiGrid}>
        <div style={styles.kpiCard}>
          <div style={styles.kpiLabel}>TOTAL REGISTERED CLIENTS</div>
          <div style={styles.kpiValue}>{customers.length}</div>
          <div style={styles.kpiSub}>Active store accounts</div>
        </div>

        <div style={styles.kpiCard}>
          <div style={styles.kpiLabel}>LOYALTY REWARDS ISSUED</div>
          <div style={{ ...styles.kpiValue, color: "#f59e0b" }}>
            {customers.reduce((s, c) => s + c.loyalty_points, 0)} pts
          </div>
          <div style={styles.kpiSub}>Points on file</div>
        </div>

        <div style={styles.kpiCard}>
          <div style={styles.kpiLabel}>TOTAL CREDIT OUTSTANDING</div>
          <div style={{ ...styles.kpiValue, color: "var(--hagon-red-hover)" }}>
            {formatMoney(customers.reduce((s, c) => s + c.balance_cents, 0))}
          </div>
          <div style={styles.kpiSub}>Outstanding balance</div>
        </div>

        <div style={styles.kpiCard}>
          <div style={styles.kpiLabel}>VIP MEMBERS</div>
          <div style={{ ...styles.kpiValue, color: "var(--hagon-red)" }}>
            {customers.filter((c) => c.vip_level === "vip" || c.vip_level === "gold").length}
          </div>
          <div style={styles.kpiSub}>Gold &amp; VIP tiers</div>
        </div>
      </div>

      {/* Search */}
      <div style={styles.searchCard}>
        <Search size={16} color="var(--hagon-text-dark)" />
        <input
          style={styles.searchInput}
          placeholder="Search by customer name, phone number, or email..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      {error && <div role="alert" style={styles.error}>{error}</div>}

      {/* Customers Table */}
      <div style={styles.tableCard}>
        <table style={styles.table}>
          <thead>
            <tr style={styles.tableHeadRow}>
              <th style={styles.th}>Customer Name</th>
              <th style={styles.th}>Contact Phone</th>
              <th style={styles.th}>Email Address</th>
              <th style={{ ...styles.th, textAlign: "center" }}>Loyalty Points</th>
              <th style={{ ...styles.th, textAlign: "center" }}>VIP Tier</th>
              <th style={{ ...styles.th, textAlign: "right" }}>Credit Limit</th>
              <th style={{ ...styles.th, textAlign: "right" }}>Account Balance</th>
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td style={styles.td} colSpan={7}>Loading customer records…</td></tr>}
            {!loading && filtered.length === 0 && (
              <tr>
                <td style={styles.td} colSpan={7}>
                  {customers.length === 0 ? "No customer records yet." : "No customers match your search."}
                </td>
              </tr>
            )}
            {filtered.map((c) => (
              <tr key={c.id} style={styles.tableRow}>
                <td style={styles.td}>
                  <div style={{ fontWeight: 700, color: "var(--hagon-text-pure)" }}>{c.name}</div>
                </td>
                <td style={styles.td}>{c.phone}</td>
                <td style={styles.td}>{c.email || "—"}</td>
                <td style={{ ...styles.td, textAlign: "center" }}>
                  <span style={styles.pointsBadge}>
                    <Star size={12} color="#f59e0b" /> {c.loyalty_points}
                  </span>
                </td>
                <td style={{ ...styles.td, textAlign: "center" }}>
                  <span style={styles.tierBadge}>{(c.vip_level || "regular").toUpperCase()}</span>
                </td>
                <td style={{ ...styles.td, textAlign: "right" }}>
                  {formatMoney(c.credit_limit_cents)}
                </td>
                <td style={{ ...styles.td, textAlign: "right", fontWeight: 700, color: c.balance_cents > 0 ? "var(--hagon-red-hover)" : "var(--hagon-text-muted)" }}>
                  {formatMoney(c.balance_cents)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Register Customer Modal */}
      {showAddModal && (
        <div className="modal-overlay">
          <div style={styles.modalBox}>
            <div style={styles.modalHeader}>
              <div style={{ fontWeight: 800, fontSize: 16 }}>Register New Customer</div>
              <button style={styles.closeBtn} onClick={() => setShowAddModal(false)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveCustomer} style={styles.modalBody}>
              <div>
                <label style={styles.fieldLabel}>Full Name *</label>
                <input
                  style={styles.input}
                  placeholder="e.g. Grace Njeri"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  autoFocus
                />
              </div>

              <div>
                <label style={styles.fieldLabel}>Phone Number *</label>
                <input
                  style={styles.input}
                  placeholder="+254 700 000 000"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  required
                />
              </div>

              <div>
                <label style={styles.fieldLabel}>Email Address (Optional)</label>
                <input
                  type="email"
                  style={styles.input}
                  placeholder="grace@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              <div>
                <label style={styles.fieldLabel}>Approved Credit Limit (KES)</label>
                <input
                  type="number"
                  min="0"
                  style={styles.input}
                  value={creditLimitStr}
                  onChange={(e) => setCreditLimitStr(e.target.value)}
                  disabled={!canSetCreditLimit}
                />
                {!canSetCreditLimit && (
                  <span style={styles.kpiSub}>Credit limits require manager approval.</span>
                )}
              </div>

              <div style={styles.modalFooter}>
                <button
                  type="button"
                  style={styles.btnSecondary}
                  onClick={() => setShowAddModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" style={styles.btnPrimary}>
                  Save Customer Account
                </button>
              </div>
            </form>
          </div>
        </div>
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
    fontWeight: 900,
    color: "var(--hagon-text-pure)",
  },
  pageSubtitle: {
    fontSize: 13,
    color: "var(--hagon-text-muted)",
    marginTop: 2,
  },
  btnPrimary: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    backgroundColor: "var(--hagon-red)",
    color: "var(--hagon-text-pure)",
    padding: "10px 18px",
    borderRadius: 8,
    fontSize: 13,
    fontWeight: 700,
    boxShadow: "0 4px 14px rgba(220, 38, 38, 0.4)",
  },
  btnSecondary: {
    backgroundColor: "var(--hagon-surface-2)",
    color: "var(--hagon-text-main)",
    padding: "9px 16px",
    borderRadius: 8,
    fontSize: 13,
  },
  kpiGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(4, 1fr)",
    gap: 16,
  },
  kpiCard: {
    backgroundColor: "var(--hagon-surface-1)",
    border: "1px solid var(--hagon-border)",
    borderRadius: 12,
    padding: "18px 20px",
    display: "flex",
    flexDirection: "column",
    gap: 4,
  },
  kpiLabel: {
    fontSize: 11,
    fontWeight: 800,
    color: "var(--hagon-text-dark)",
    letterSpacing: "0.06em",
  },
  kpiValue: {
    fontSize: 22,
    fontWeight: 900,
    color: "var(--hagon-text-pure)",
    fontFamily: "'JetBrains Mono', monospace",
  },
  kpiSub: {
    fontSize: 11.5,
    color: "var(--hagon-text-muted)",
  },
  searchCard: {
    backgroundColor: "var(--hagon-surface-1)",
    border: "1px solid var(--hagon-border)",
    borderRadius: 8,
    padding: "0 12px",
    display: "flex",
    alignItems: "center",
  },
  searchInput: {
    backgroundColor: "transparent",
    border: "none",
    padding: "10px 12px",
    color: "var(--hagon-text-pure)",
    fontSize: 13,
    outline: "none",
    width: "100%",
  },
  tableCard: {
    backgroundColor: "var(--hagon-surface-1)",
    border: "1px solid var(--hagon-border)",
    borderRadius: 12,
    overflow: "hidden",
  },
  error: {
    padding: "10px 12px",
    color: "#fecaca",
    background: "rgba(220, 38, 38, 0.12)",
    border: "1px solid rgba(220, 38, 38, 0.35)",
    borderRadius: 6,
    fontSize: 13,
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    fontSize: 13,
  },
  tableHeadRow: {
    backgroundColor: "var(--hagon-surface-2)",
    borderBottom: "1px solid var(--hagon-border)",
  },
  th: {
    textAlign: "left",
    padding: "12px 16px",
    color: "var(--hagon-text-muted)",
    fontSize: 11.5,
    fontWeight: 700,
  },
  tableRow: {
    borderBottom: "1px solid var(--hagon-border)",
  },
  td: {
    padding: "12px 16px",
    color: "var(--hagon-text-main)",
  },
  pointsBadge: {
    display: "inline-flex",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(245, 158, 11, 0.12)",
    color: "#f59e0b",
    padding: "3px 8px",
    borderRadius: 4,
    fontSize: 11,
    fontWeight: 800,
  },
  tierBadge: {
    backgroundColor: "var(--hagon-surface-2)",
    color: "var(--hagon-text-pure)",
    padding: "2px 6px",
    borderRadius: 4,
    fontSize: 10,
    fontWeight: 800,
  },
  modalBox: {
    backgroundColor: "var(--hagon-surface-0)",
    border: "1px solid var(--hagon-border)",
    borderRadius: 16,
    width: "100%",
    maxWidth: 440,
    overflow: "hidden",
  },
  modalHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "16px 20px",
    backgroundColor: "var(--hagon-surface-1)",
    borderBottom: "1px solid var(--hagon-border)",
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 6,
    backgroundColor: "var(--hagon-surface-2)",
    color: "var(--hagon-text-muted)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  modalBody: {
    padding: 20,
    display: "flex",
    flexDirection: "column",
    gap: 12,
  },
  fieldLabel: {
    display: "block",
    fontSize: 11.5,
    fontWeight: 700,
    color: "var(--hagon-text-muted)",
    marginBottom: 4,
  },
  input: {
    backgroundColor: "var(--hagon-surface-1)",
    border: "1px solid var(--hagon-border)",
    borderRadius: 8,
    padding: "9px 12px",
    color: "var(--hagon-text-pure)",
    fontSize: 13,
    outline: "none",
    width: "100%",
    boxSizing: "border-box",
  },
  modalFooter: {
    display: "flex",
    justifyContent: "flex-end",
    gap: 10,
    marginTop: 8,
  },
};
