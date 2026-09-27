import React, { useEffect, useState } from "react";
import { Sale } from "@/types";
import { DataService } from "@/api/dataService";
import { formatMoney } from "@/hooks/money";
import ReceiptModal from "@/components/ReceiptModal";
import ReturnModal from "@/components/ReturnModal";
import {
  Search,
  Printer,
  RotateCcw,
  Ban,
  FileText,
  CreditCard,
  Banknote,
  Smartphone,
} from "lucide-react";

export default function Invoicing() {
  const [sales, setSales] = useState<Sale[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState("");
  const [datePreset, setDatePreset] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [paymentFilter, setPaymentFilter] = useState("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  // Modals
  const [selectedSaleForView, setSelectedSaleForView] = useState<Sale | null>(null);
  const [selectedSaleForReturn, setSelectedSaleForReturn] = useState<Sale | null>(null);

  useEffect(() => {
    loadSales();
  }, [fromDate, toDate]);

  async function loadSales() {
    setLoading(true);
    const data = await DataService.getSales(fromDate || undefined, toDate || undefined);
    setSales(data);
    setLoading(false);
  }

  // Handle Preset changes
  const applyDatePreset = (preset: string) => {
    setDatePreset(preset);
    const now = new Date();
    if (preset === "today") {
      const todayStr = now.toISOString().slice(0, 10);
      setFromDate(todayStr);
      setToDate(todayStr);
    } else if (preset === "yesterday") {
      const yest = new Date(now.getTime() - 86400000).toISOString().slice(0, 10);
      setFromDate(yest);
      setToDate(yest);
    } else if (preset === "7days") {
      const past7 = new Date(now.getTime() - 7 * 86400000).toISOString().slice(0, 10);
      setFromDate(past7);
      setToDate(now.toISOString().slice(0, 10));
    } else if (preset === "month") {
      const firstDay = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
      setFromDate(firstDay);
      setToDate(now.toISOString().slice(0, 10));
    } else {
      setFromDate("");
      setToDate("");
    }
  };

  const handleVoidSale = async (sale: Sale) => {
    if (!confirm(`Are you sure you want to void receipt #${sale.receipt_no}? This will restore all product quantities to inventory.`)) {
      return;
    }
    await DataService.voidSale(sale.id);
    loadSales();
  };

  const handleReturnConfirm = async (payload: {
    items: { product_id: string; quantity: number }[];
    reason: string;
    refund_method: "cash" | "card" | "mpesa" | "other";
  }) => {
    if (!selectedSaleForReturn) return;
    await DataService.returnSale(selectedSaleForReturn.id, payload);
    setSelectedSaleForReturn(null);
    loadSales();
  };

  // Filtered dataset
  const filteredSales = sales.filter((s) => {
    const q = search.toLowerCase();
    const matchSearch =
      !search ||
      s.receipt_no.toLowerCase().includes(q) ||
      (s.customer_name && s.customer_name.toLowerCase().includes(q)) ||
      (s.cashier_name && s.cashier_name.toLowerCase().includes(q));

    const matchStatus = statusFilter === "all" || s.status === statusFilter;
    const matchPayment = paymentFilter === "all" || s.payment_method === paymentFilter;

    return matchSearch && matchStatus && matchPayment;
  });

  // KPI calculations
  const completedSales = filteredSales.filter((s) => s.status === "completed");
  const totalRevenueCents = completedSales.reduce((sum, s) => sum + s.total_cents, 0);
  const avgBasketCents = completedSales.length > 0 ? Math.round(totalRevenueCents / completedSales.length) : 0;
  const voidedCount = filteredSales.filter((s) => s.status === "voided").length;

  return (
    <div style={styles.container}>
      {/* Header Bar */}
      <div style={styles.topHeader}>
        <div>
          <h1 style={styles.pageTitle}>Invoices &amp; Sales Transactions</h1>
          <div style={styles.pageSubtitle}>
            Track all sales receipts, print tax invoices, manage customer returns and voids
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div style={styles.kpiGrid}>
        <div style={styles.kpiCard}>
          <div style={styles.kpiLabel}>TOTAL INVOICED REVENUE</div>
          <div style={styles.kpiValue}>{formatMoney(totalRevenueCents)}</div>
          <div style={styles.kpiSub}>{completedSales.length} completed transactions</div>
        </div>

        <div style={styles.kpiCard}>
          <div style={styles.kpiLabel}>AVERAGE BASKET SIZE</div>
          <div style={{ ...styles.kpiValue, color: "#60a5fa" }}>{formatMoney(avgBasketCents)}</div>
          <div style={styles.kpiSub}>Per customer checkout</div>
        </div>

        <div style={styles.kpiCard}>
          <div style={styles.kpiLabel}>TOTAL INVOICES</div>
          <div style={styles.kpiValue}>{filteredSales.length}</div>
          <div style={styles.kpiSub}>Records in view</div>
        </div>

        <div style={styles.kpiCard}>
          <div style={styles.kpiLabel}>VOIDS &amp; RETURNS</div>
          <div style={{ ...styles.kpiValue, color: voidedCount > 0 ? "#f87171" : "#94a3b8" }}>
            {voidedCount}
          </div>
          <div style={styles.kpiSub}>Reversed transactions</div>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div style={styles.filtersCard}>
        <div style={styles.filterRow}>
          {/* Search */}
          <div style={styles.searchBox}>
            <Search size={16} color="#94a3b8" />
            <input
              style={styles.searchInput}
              placeholder="Search receipt #, customer name, or cashier..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          {/* Quick Date Presets */}
          <div style={styles.presetGroup}>
            {[
              { id: "all", label: "All Time" },
              { id: "today", label: "Today" },
              { id: "yesterday", label: "Yesterday" },
              { id: "7days", label: "7 Days" },
              { id: "month", label: "This Month" },
            ].map((p) => (
              <button
                key={p.id}
                style={{
                  ...styles.presetBtn,
                  ...(datePreset === p.id ? styles.presetBtnActive : {}),
                }}
                onClick={() => applyDatePreset(p.id)}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div style={styles.subFilterRow}>
          {/* Status select */}
          <div style={styles.filterItem}>
            <span style={styles.filterItemLabel}>Status:</span>
            <select
              style={styles.select}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="all">All Statuses</option>
              <option value="completed">Completed</option>
              <option value="voided">Voided</option>
              <option value="refunded">Refunded</option>
            </select>
          </div>

          {/* Payment method select */}
          <div style={styles.filterItem}>
            <span style={styles.filterItemLabel}>Payment Method:</span>
            <select
              style={styles.select}
              value={paymentFilter}
              onChange={(e) => setPaymentFilter(e.target.value)}
            >
              <option value="all">All Methods</option>
              <option value="cash">Cash Till</option>
              <option value="mpesa">M-Pesa</option>
              <option value="card">Card</option>
              <option value="other">Other / Split</option>
            </select>
          </div>

          {/* Custom Date Pickers */}
          <div style={styles.filterItem}>
            <span style={styles.filterItemLabel}>From:</span>
            <input
              type="date"
              style={styles.dateInput}
              value={fromDate}
              onChange={(e) => {
                setDatePreset("custom");
                setFromDate(e.target.value);
              }}
            />
          </div>
          <div style={styles.filterItem}>
            <span style={styles.filterItemLabel}>To:</span>
            <input
              type="date"
              style={styles.dateInput}
              value={toDate}
              onChange={(e) => {
                setDatePreset("custom");
                setToDate(e.target.value);
              }}
            />
          </div>
        </div>
      </div>

      {/* Invoices Table */}
      <div style={styles.tableCard}>
        {loading ? (
          <div style={styles.loadingWrap}>Loading sales invoices...</div>
        ) : filteredSales.length === 0 ? (
          <div style={styles.emptyWrap}>
            <FileText size={40} color="#475569" />
            <p style={{ marginTop: 10, color: "#94a3b8" }}>No invoices found matching your filters.</p>
          </div>
        ) : (
          <table style={styles.table}>
            <thead>
              <tr style={styles.tableHeadRow}>
                <th style={styles.th}>Receipt #</th>
                <th style={styles.th}>Date &amp; Time</th>
                <th style={styles.th}>Cashier / Store</th>
                <th style={styles.th}>Customer</th>
                <th style={styles.th}>Payment</th>
                <th style={{ ...styles.th, textAlign: "right" }}>Total (KES)</th>
                <th style={{ ...styles.th, textAlign: "center" }}>Status</th>
                <th style={{ ...styles.th, textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredSales.map((sale) => {
                const isCompleted = sale.status === "completed";
                const isVoided = sale.status === "voided";

                return (
                  <tr key={sale.id} style={styles.tableRow}>
                    <td style={styles.tdReceipt}>
                      <button
                        style={styles.receiptLink}
                        onClick={() => setSelectedSaleForView(sale)}
                        title="Click to view & print invoice"
                      >
                        {sale.receipt_no}
                      </button>
                    </td>

                    <td style={styles.td}>
                      {new Date(sale.created_at).toLocaleString([], {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </td>

                    <td style={styles.td}>
                      <div style={{ fontWeight: 600, color: "#f1f5f9" }}>
                        {sale.cashier_name || "Cashier"}
                      </div>
                      <div style={{ fontSize: 11, color: "#64748b" }}>
                        {sale.store_name || "Main Store"}
                      </div>
                    </td>

                    <td style={styles.td}>
                      {sale.customer_name ? (
                        <div>
                          <div style={{ color: "#e2e8f0" }}>{sale.customer_name}</div>
                          {sale.customer_phone && (
                            <div style={{ fontSize: 11, color: "#64748b" }}>{sale.customer_phone}</div>
                          )}
                        </div>
                      ) : (
                        <span style={{ color: "#64748b" }}>Walk-in</span>
                      )}
                    </td>

                    <td style={styles.td}>
                      <div style={styles.paymentTag}>
                        {sale.payment_method === "cash" && <Banknote size={14} color="#34d399" />}
                        {sale.payment_method === "mpesa" && <Smartphone size={14} color="#60a5fa" />}
                        {sale.payment_method === "card" && <CreditCard size={14} color="#f59e0b" />}
                        <span style={{ textTransform: "uppercase" }}>{sale.payment_method}</span>
                      </div>
                    </td>

                    <td style={{ ...styles.td, textAlign: "right" }}>
                      <span style={styles.totalCentsText}>
                        {formatMoney(sale.total_cents)}
                      </span>
                    </td>

                    <td style={{ ...styles.td, textAlign: "center" }}>
                      <span
                        style={{
                          ...styles.statusBadge,
                          ...(isCompleted
                            ? styles.statusCompleted
                            : isVoided
                            ? styles.statusVoided
                            : styles.statusRefunded),
                        }}
                      >
                        {sale.status}
                      </span>
                    </td>

                    <td style={{ ...styles.td, textAlign: "right" }}>
                      <div style={styles.actionRow}>
                        <button
                          style={styles.actionBtnPrimary}
                          onClick={() => setSelectedSaleForView(sale)}
                          title="View & Print Invoice"
                        >
                          <Printer size={14} />
                          <span>Print</span>
                        </button>

                        {isCompleted && (
                          <>
                            <button
                              style={styles.actionBtnReturn}
                              onClick={() => setSelectedSaleForReturn(sale)}
                              title="Process Customer Return"
                            >
                              <RotateCcw size={14} />
                            </button>

                            <button
                              style={styles.actionBtnVoid}
                              onClick={() => handleVoidSale(sale)}
                              title="Void Sale & Restore Stock"
                            >
                              <Ban size={14} />
                            </button>
                          </>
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

      {/* Invoice / Receipt Modal */}
      {selectedSaleForView && (
        <ReceiptModal
          sale={selectedSaleForView}
          onClose={() => setSelectedSaleForView(null)}
        />
      )}

      {/* Customer Return Modal */}
      {selectedSaleForReturn && (
        <ReturnModal
          sale={selectedSaleForReturn}
          onClose={() => setSelectedSaleForReturn(null)}
          onConfirm={handleReturnConfirm}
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
  filtersCard: {
    backgroundColor: "#121215",
    border: "1px solid #27272a",
    borderRadius: 8,
    padding: 16,
    display: "flex",
    flexDirection: "column",
    gap: 12,
  },
  filterRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 16,
    flexWrap: "wrap",
  },
  searchBox: {
    display: "flex",
    alignItems: "center",
    backgroundColor: "#09090b",
    border: "1px solid #27272a",
    borderRadius: 6,
    padding: "0 12px",
    flex: 1,
    minWidth: 280,
  },
  searchInput: {
    backgroundColor: "transparent",
    border: "none",
    color: "#f4f4f5",
    padding: "9px 10px",
    fontSize: 13,
    outline: "none",
    width: "100%",
  },
  presetGroup: {
    display: "flex",
    gap: 6,
  },
  presetBtn: {
    backgroundColor: "#18181b",
    border: "1px solid #27272a",
    color: "#a1a1aa",
    padding: "6px 12px",
    borderRadius: 6,
    fontSize: 11.5,
    fontWeight: 600,
    cursor: "pointer",
  },
  presetBtnActive: {
    backgroundColor: "#dc2626",
    color: "#fff",
    borderColor: "#ef4444",
    fontWeight: 700,
    boxShadow: "0 2px 8px rgba(220, 38, 38, 0.4)",
  },
  subFilterRow: {
    display: "flex",
    alignItems: "center",
    gap: 16,
    flexWrap: "wrap",
    borderTop: "1px solid #27272a",
    paddingTop: 10,
  },
  filterItem: {
    display: "flex",
    alignItems: "center",
    gap: 8,
  },
  filterItemLabel: {
    fontSize: 11,
    fontWeight: 700,
    color: "#71717a",
  },
  select: {
    backgroundColor: "#09090b",
    border: "1px solid #27272a",
    color: "#f4f4f5",
    borderRadius: 6,
    padding: "6px 10px",
    fontSize: 12,
    outline: "none",
  },
  dateInput: {
    backgroundColor: "#09090b",
    border: "1px solid #27272a",
    color: "#f4f4f5",
    borderRadius: 6,
    padding: "5px 8px",
    fontSize: 12,
    outline: "none",
  },
  tableCard: {
    backgroundColor: "#121215",
    border: "1px solid #27272a",
    borderRadius: 8,
    overflow: "hidden",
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
    padding: "10px 14px",
    color: "#a1a1aa",
    fontSize: 11,
    fontWeight: 800,
    letterSpacing: "0.04em",
  },
  tableRow: {
    borderBottom: "1px solid #27272a",
    transition: "background-color 0.15s ease",
  },
  td: {
    padding: "11px 14px",
    color: "#e4e4e7",
  },
  tdReceipt: {
    padding: "11px 14px",
  },
  receiptLink: {
    background: "transparent",
    color: "#ef4444",
    fontFamily: "'JetBrains Mono', monospace",
    fontWeight: 800,
    fontSize: 12.5,
    cursor: "pointer",
    padding: 0,
    border: "none",
  },
  paymentTag: {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#18181b",
    border: "1px solid #27272a",
    padding: "3px 8px",
    borderRadius: 4,
    fontSize: 11,
    fontWeight: 700,
    color: "#e4e4e7",
  },
  totalCentsText: {
    fontFamily: "'JetBrains Mono', monospace",
    fontWeight: 800,
    color: "#f4f4f5",
    fontSize: 13.5,
  },
  statusBadge: {
    display: "inline-block",
    padding: "2px 7px",
    borderRadius: 4,
    fontSize: 10,
    fontWeight: 800,
    textTransform: "uppercase",
    letterSpacing: "0.04em",
  },
  statusCompleted: {
    backgroundColor: "rgba(34, 197, 94, 0.12)",
    color: "#4ade80",
  },
  statusVoided: {
    backgroundColor: "rgba(239, 68, 68, 0.15)",
    color: "#ef4444",
  },
  statusRefunded: {
    backgroundColor: "rgba(234, 179, 8, 0.12)",
    color: "#facc15",
  },
  actionRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 6,
  },
  actionBtnPrimary: {
    display: "flex",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#18181b",
    border: "1px solid #27272a",
    color: "#f4f4f5",
    padding: "5px 10px",
    borderRadius: 4,
    fontSize: 11.5,
    fontWeight: 700,
    cursor: "pointer",
  },
  actionBtnReturn: {
    backgroundColor: "rgba(234, 179, 8, 0.12)",
    color: "#facc15",
    border: "1px solid rgba(234, 179, 8, 0.25)",
    width: 28,
    height: 28,
    borderRadius: 4,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
  },
  actionBtnVoid: {
    backgroundColor: "rgba(239, 68, 68, 0.15)",
    color: "#ef4444",
    border: "1px solid rgba(239, 68, 68, 0.3)",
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
    color: "#71717a",
  },
  emptyWrap: {
    padding: 60,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
  },
};
