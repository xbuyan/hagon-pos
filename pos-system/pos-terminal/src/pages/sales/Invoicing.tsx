import React, { useEffect, useState } from "react";
import { Sale } from "@/types";
import { DataService } from "@/api/dataService";
import { formatMoney } from "@/hooks/money";
import ReceiptModal from "@/features/invoices/components/ReceiptModal";
import ReturnModal from "@/features/invoices/components/ReturnModal";
import CreateInvoiceModal from "@/features/invoices/components/CreateInvoiceModal";
import InvoiceFilters from "@/features/invoices/components/InvoiceFilters";
import SalesComparisonChart from "@/features/invoices/components/SalesComparisonChart";
import {
  Printer,
  RotateCcw,
  Ban,
  FileText,
  CreditCard,
  Banknote,
  Smartphone,
  Plus,
} from "lucide-react";

export default function Invoicing() {
  const [sales, setSales] = useState<Sale[]>([]);
  const [analysisSales, setAnalysisSales] = useState<Sale[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateInvoice, setShowCreateInvoice] = useState(false);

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
    const [data, completeHistory] = await Promise.all([
      DataService.getSales(fromDate || undefined, toDate || undefined),
      DataService.getSales(),
    ]);
    setSales(data);
    setAnalysisSales(completeHistory);
    setLoading(false);
  }

  function handleInvoiceCreated(sale: Sale) {
    setShowCreateInvoice(false);
    setSelectedSaleForView(sale);
    void loadSales();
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
        <button type="button" style={styles.createInvoiceBtn} onClick={() => setShowCreateInvoice(true)}>
          <Plus size={16} /> Create Customer Invoice
        </button>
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
          <div style={{ ...styles.kpiValue, color: "var(--hagon-primary)" }}>{formatMoney(avgBasketCents)}</div>
          <div style={styles.kpiSub}>Per customer checkout</div>
        </div>

        <div style={styles.kpiCard}>
          <div style={styles.kpiLabel}>TOTAL INVOICES</div>
          <div style={styles.kpiValue}>{filteredSales.length}</div>
          <div style={styles.kpiSub}>Records in view</div>
        </div>

        <div style={styles.kpiCard}>
          <div style={styles.kpiLabel}>VOIDS &amp; RETURNS</div>
          <div style={{ ...styles.kpiValue, color: voidedCount > 0 ? "#f87171" : "var(--hagon-text-muted)" }}>
            {voidedCount}
          </div>
          <div style={styles.kpiSub}>Reversed transactions</div>
        </div>
      </div>

      <SalesComparisonChart sales={analysisSales} />

      <InvoiceFilters
        search={search}
        onSearchChange={setSearch}
        datePreset={datePreset}
        onDatePresetChange={applyDatePreset}
        status={statusFilter}
        onStatusChange={setStatusFilter}
        payment={paymentFilter}
        onPaymentChange={setPaymentFilter}
        fromDate={fromDate}
        onFromDateChange={(value) => { setDatePreset("custom"); setFromDate(value); }}
        toDate={toDate}
        onToDateChange={(value) => { setDatePreset("custom"); setToDate(value); }}
      />

      {/* Invoices Table */}
      <div style={styles.tableCard}>
        {loading ? (
          <div style={styles.loadingWrap}>Loading sales invoices...</div>
        ) : filteredSales.length === 0 ? (
          <div style={styles.emptyWrap}>
            <FileText size={40} color="var(--hagon-text-dark)" />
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
                      <div style={{ fontWeight: 600, color: "var(--hagon-text-pure)" }}>
                        {sale.cashier_name || "Cashier"}
                      </div>
                      <div style={{ fontSize: 11, color: "var(--hagon-text-dark)" }}>
                        {sale.store_name || "Main Store"}
                      </div>
                    </td>

                    <td style={styles.td}>
                      {sale.customer_name ? (
                        <div>
                          <div style={{ color: "var(--hagon-text-main)" }}>{sale.customer_name}</div>
                          {sale.customer_phone && (
                            <div style={{ fontSize: 11, color: "var(--hagon-text-dark)" }}>{sale.customer_phone}</div>
                          )}
                        </div>
                      ) : (
                        <span style={{ color: "var(--hagon-text-dark)" }}>Walk-in</span>
                      )}
                    </td>

                    <td style={styles.td}>
                      <div style={styles.paymentTag}>
                        {sale.payment_method === "cash" && <Banknote size={14} color="#34d399" />}
                        {sale.payment_method === "mpesa" && <Smartphone size={14} color="var(--hagon-primary)" />}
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

      {showCreateInvoice && <CreateInvoiceModal onClose={() => setShowCreateInvoice(false)} onCreated={handleInvoiceCreated} />}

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
    padding: "22px 28px",
    display: "flex",
    flexDirection: "column",
    gap: 18,
    backgroundColor: "var(--hagon-bg)",
    color: "var(--hagon-text-main)",
    minHeight: "100%",
  },
  topHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 16,
    flexWrap: "wrap",
  },
  createInvoiceBtn: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    minHeight: 40,
    padding: "0 16px",
    border: "1px solid var(--hagon-primary)",
    borderRadius: 6,
    background: "var(--hagon-primary)",
    color: "#ffffff",
    fontSize: 12,
    fontWeight: 750,
    cursor: "pointer",
    transition: "background .15s ease, transform .15s ease",
  },
  pageTitle: {
    fontSize: 22,
    fontWeight: 800,
    color: "var(--hagon-text-pure)",
    letterSpacing: "-0.02em",
    margin: 0,
  },
  pageSubtitle: {
    fontSize: 12.5,
    color: "var(--hagon-text-muted)",
    marginTop: 5,
  },
  kpiGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
    gap: 14,
  },
  kpiCard: {
    backgroundColor: "var(--hagon-surface-1)",
    border: "1px solid var(--hagon-border)",
    borderRadius: 8,
    padding: "16px 18px",
    display: "flex",
    flexDirection: "column",
    gap: 5,
    minWidth: 0,
  },
  kpiLabel: {
    fontSize: 10,
    fontWeight: 800,
    color: "var(--hagon-text-muted)",
    letterSpacing: "0.075em",
  },
  kpiValue: {
    fontSize: 24,
    fontWeight: 850,
    color: "var(--hagon-text-pure)",
    fontFamily: "'JetBrains Mono', monospace",
    letterSpacing: "-0.035em",
  },
  kpiSub: {
    fontSize: 11.5,
    color: "var(--hagon-text-muted)",
  },
  tableCard: {
    backgroundColor: "var(--hagon-surface-1)",
    border: "1px solid var(--hagon-border)",
    borderRadius: 8,
    overflowX: "auto",
    overflowY: "hidden",
  },
  table: {
    width: "100%",
    minWidth: 940,
    borderCollapse: "collapse",
    fontSize: 12.5,
  },
  tableHeadRow: {
    backgroundColor: "var(--hagon-surface-2)",
    borderBottom: "1px solid var(--hagon-border-strong)",
  },
  th: {
    textAlign: "left",
    padding: "11px 14px",
    color: "var(--hagon-text-muted)",
    fontSize: 10.5,
    fontWeight: 800,
    letterSpacing: "0.055em",
    whiteSpace: "nowrap",
  },
  tableRow: {
    borderBottom: "1px solid var(--hagon-border)",
    transition: "background-color .15s ease",
  },
  td: {
    padding: "12px 14px",
    color: "var(--hagon-text-main)",
    whiteSpace: "nowrap",
  },
  tdReceipt: {
    padding: "12px 14px",
    whiteSpace: "nowrap",
  },
  receiptLink: {
    background: "transparent",
    color: "var(--hagon-primary)",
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
    backgroundColor: "var(--hagon-surface-2)",
    border: "1px solid var(--hagon-border)",
    padding: "4px 8px",
    borderRadius: 5,
    fontSize: 10.5,
    fontWeight: 700,
    color: "var(--hagon-text-main)",
  },
  totalCentsText: {
    fontFamily: "'JetBrains Mono', monospace",
    fontWeight: 800,
    color: "var(--hagon-text-pure)",
    fontSize: 13,
  },
  statusBadge: {
    display: "inline-block",
    padding: "4px 8px",
    borderRadius: 4,
    fontSize: 9.5,
    fontWeight: 800,
    textTransform: "uppercase",
    letterSpacing: "0.045em",
  },
  statusCompleted: {
    backgroundColor: "rgba(34, 197, 94, 0.12)",
    color: "#4ade80",
  },
  statusVoided: {
    backgroundColor: "rgba(239, 68, 68, 0.15)",
    color: "#f87171",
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
    gap: 5,
    backgroundColor: "var(--hagon-surface-2)",
    border: "1px solid var(--hagon-border-strong)",
    color: "var(--hagon-text-main)",
    padding: "6px 10px",
    borderRadius: 5,
    fontSize: 11,
    fontWeight: 700,
    cursor: "pointer",
  },
  actionBtnReturn: {
    backgroundColor: "rgba(234, 179, 8, 0.10)",
    color: "#facc15",
    border: "1px solid rgba(234, 179, 8, 0.25)",
    width: 29,
    height: 29,
    borderRadius: 5,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
  },
  actionBtnVoid: {
    backgroundColor: "rgba(239, 68, 68, 0.10)",
    color: "#f87171",
    border: "1px solid rgba(239, 68, 68, 0.25)",
    width: 29,
    height: 29,
    borderRadius: 5,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
  },
  loadingWrap: {
    padding: 44,
    textAlign: "center",
    color: "var(--hagon-text-muted)",
    fontSize: 12,
  },
  emptyWrap: {
    padding: 60,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
  },
};
