import React, { useState } from "react";
import { Customer } from "@/types";
import { formatMoney } from "@/hooks/money";
import {
  Users,
  UserPlus,
  Search,
  Star,
  CreditCard,
  Phone,
  Mail,
  Award,
  X,
} from "lucide-react";

const INITIAL_CUSTOMERS: Customer[] = [
  {
    id: "cust-1",
    name: "Daniel Maina",
    phone: "+254 712 345 678",
    email: "daniel.maina@gmail.com",
    loyalty_points: 450,
    credit_limit_cents: 5000000, // 50,000 KES
    balance_cents: 0,
    vip_level: "gold",
  },
  {
    id: "cust-2",
    name: "Mercy Chebet",
    phone: "+254 723 999 888",
    email: "mercy.chebet@yahoo.com",
    loyalty_points: 120,
    credit_limit_cents: 2000000,
    balance_cents: 145000,
    vip_level: "silver",
  },
  {
    id: "cust-3",
    name: "John Mwangi",
    phone: "+254 733 111 222",
    loyalty_points: 890,
    credit_limit_cents: 10000000,
    balance_cents: 0,
    vip_level: "vip",
  },
];

export default function Customers() {
  const [customers, setCustomers] = useState<Customer[]>(() => {
    try {
      const raw = localStorage.getItem("hagon_customers");
      return raw ? JSON.parse(raw) : INITIAL_CUSTOMERS;
    } catch {
      return INITIAL_CUSTOMERS;
    }
  });

  const [search, setSearch] = useState("");
  const [showAddModal, setShowAddModal] = useState(false);

  // Form
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [creditLimitStr, setCreditLimitStr] = useState("10000");

  const handleSaveCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !phone.trim()) return;

    const newCust: Customer = {
      id: `cust-${Date.now()}`,
      name: name.trim(),
      phone: phone.trim(),
      email: email.trim() || undefined,
      loyalty_points: 50, // welcome bonus
      credit_limit_cents: Math.round(parseFloat(creditLimitStr || "0") * 100),
      balance_cents: 0,
      vip_level: "regular",
    };

    const updated = [newCust, ...customers];
    setCustomers(updated);
    localStorage.setItem("hagon_customers", JSON.stringify(updated));
    setShowAddModal(false);
    setName("");
    setPhone("");
    setEmail("");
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
            Store credit limits, loyalty points, contact ledger, and VIP customer profiles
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
          <div style={styles.kpiSub}>Redeemable at till checkout</div>
        </div>

        <div style={styles.kpiCard}>
          <div style={styles.kpiLabel}>TOTAL CREDIT OUTSTANDING</div>
          <div style={{ ...styles.kpiValue, color: "#ef4444" }}>
            {formatMoney(customers.reduce((s, c) => s + c.balance_cents, 0))}
          </div>
          <div style={styles.kpiSub}>Customer store credit due</div>
        </div>

        <div style={styles.kpiCard}>
          <div style={styles.kpiLabel}>VIP MEMBERS</div>
          <div style={{ ...styles.kpiValue, color: "#dc2626" }}>
            {customers.filter((c) => c.vip_level === "vip" || c.vip_level === "gold").length}
          </div>
          <div style={styles.kpiSub}>Gold &amp; VIP tiers</div>
        </div>
      </div>

      {/* Search */}
      <div style={styles.searchCard}>
        <Search size={16} color="#71717a" />
        <input
          style={styles.searchInput}
          placeholder="Search by customer name, phone number, or email..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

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
            {filtered.map((c) => (
              <tr key={c.id} style={styles.tableRow}>
                <td style={styles.td}>
                  <div style={{ fontWeight: 700, color: "#ffffff" }}>{c.name}</div>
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
                <td style={{ ...styles.td, textAlign: "right", fontWeight: 700, color: c.balance_cents > 0 ? "#f87171" : "#a1a1aa" }}>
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
                  style={styles.input}
                  value={creditLimitStr}
                  onChange={(e) => setCreditLimitStr(e.target.value)}
                />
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
    color: "#ffffff",
  },
  pageSubtitle: {
    fontSize: 13,
    color: "#a1a1aa",
    marginTop: 2,
  },
  btnPrimary: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#dc2626",
    color: "#fff",
    padding: "10px 18px",
    borderRadius: 8,
    fontSize: 13,
    fontWeight: 700,
    boxShadow: "0 4px 14px rgba(220, 38, 38, 0.4)",
  },
  btnSecondary: {
    backgroundColor: "#1f1f23",
    color: "#d4d4d8",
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
    backgroundColor: "#121215",
    border: "1px solid #27272a",
    borderRadius: 12,
    padding: "18px 20px",
    display: "flex",
    flexDirection: "column",
    gap: 4,
  },
  kpiLabel: {
    fontSize: 11,
    fontWeight: 800,
    color: "#71717a",
    letterSpacing: "0.06em",
  },
  kpiValue: {
    fontSize: 22,
    fontWeight: 900,
    color: "#ffffff",
    fontFamily: "'JetBrains Mono', monospace",
  },
  kpiSub: {
    fontSize: 11.5,
    color: "#a1a1aa",
  },
  searchCard: {
    backgroundColor: "#121215",
    border: "1px solid #27272a",
    borderRadius: 8,
    padding: "0 12px",
    display: "flex",
    alignItems: "center",
  },
  searchInput: {
    backgroundColor: "transparent",
    border: "none",
    padding: "10px 12px",
    color: "#ffffff",
    fontSize: 13,
    outline: "none",
    width: "100%",
  },
  tableCard: {
    backgroundColor: "#121215",
    border: "1px solid #27272a",
    borderRadius: 12,
    overflow: "hidden",
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    fontSize: 13,
  },
  tableHeadRow: {
    backgroundColor: "#18181c",
    borderBottom: "1px solid #27272a",
  },
  th: {
    textAlign: "left",
    padding: "12px 16px",
    color: "#a1a1aa",
    fontSize: 11.5,
    fontWeight: 700,
  },
  tableRow: {
    borderBottom: "1px solid #1f1f24",
  },
  td: {
    padding: "12px 16px",
    color: "#d4d4d8",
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
    backgroundColor: "#1f1f23",
    color: "#ffffff",
    padding: "2px 6px",
    borderRadius: 4,
    fontSize: 10,
    fontWeight: 800,
  },
  modalBox: {
    backgroundColor: "#0d0d10",
    border: "1px solid #27272a",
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
    backgroundColor: "#141417",
    borderBottom: "1px solid #27272a",
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 6,
    backgroundColor: "#1f1f23",
    color: "#a1a1aa",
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
    color: "#a1a1aa",
    marginBottom: 4,
  },
  input: {
    backgroundColor: "#141417",
    border: "1px solid #27272a",
    borderRadius: 8,
    padding: "9px 12px",
    color: "#ffffff",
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
