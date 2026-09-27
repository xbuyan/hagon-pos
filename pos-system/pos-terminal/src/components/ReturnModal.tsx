import React, { useState } from "react";
import { Sale } from "@/types";
import { formatMoney } from "@/hooks/money";
import { X, RotateCcw, AlertTriangle } from "lucide-react";

interface Props {
  sale: Sale;
  onClose: () => void;
  onConfirm: (payload: {
    items: { product_id: string; quantity: number }[];
    reason: string;
    refund_method: "cash" | "card" | "mpesa" | "other";
  }) => Promise<void>;
}

export default function ReturnModal({ sale, onClose, onConfirm }: Props) {
  const [returnQtys, setReturnQtys] = useState<Record<string, number>>({});
  const [reason, setReason] = useState("Customer return - defective or unsatisfied");
  const [refundMethod, setRefundMethod] = useState<"cash" | "card" | "mpesa" | "other">(
    sale.payment_method === "cash" || sale.payment_method === "card" || sale.payment_method === "mpesa"
      ? sale.payment_method
      : "other",
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleQtyChange = (productId: string, maxQty: number, val: number) => {
    const clamped = Math.max(0, Math.min(maxQty, val));
    setReturnQtys((prev) => ({ ...prev, [productId]: clamped }));
  };

  const selectedItems = (sale.items || [])
    .filter((i) => (returnQtys[i.product_id] || 0) > 0)
    .map((i) => ({
      product_id: i.product_id,
      quantity: returnQtys[i.product_id] || 0,
      refundCents: sale.subtotal_cents > 0
        ? Math.round(
            (i.line_total_cents * sale.total_cents * (returnQtys[i.product_id] || 0)) /
              (sale.subtotal_cents * i.quantity),
          )
        : 0,
    }));

  const totalRefundCents = selectedItems.reduce((sum, i) => sum + i.refundCents, 0);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (selectedItems.length === 0) {
      setError("Please select at least one item and quantity to return.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onConfirm({
        items: selectedItems.map((i) => ({
          product_id: i.product_id,
          quantity: i.quantity,
        })),
        reason,
        refund_method: refundMethod,
      });
      onClose();
    } catch (err: any) {
      setError(err?.response?.data?.error || "Failed to process return.");
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-overlay">
      <div style={styles.modalBox}>
        <div style={styles.header}>
          <div style={styles.headerLeft}>
            <RotateCcw size={18} color="#f59e0b" />
            <div>
              <h2 style={styles.title}>Process Sale Return &amp; Refund</h2>
              <div style={styles.subtitle}>Receipt #{sale.receipt_no}</div>
            </div>
          </div>
          <button style={styles.closeBtn} onClick={onClose} disabled={submitting}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={styles.body}>
          <div style={styles.alertNotice}>
            <AlertTriangle size={16} color="#f59e0b" style={{ flexShrink: 0 }} />
            <span>
              Returned quantities are recorded and restocked. Cash refunds are paid
              from the active register shift; non-cash refunds are recorded for
              processing through the selected payment channel.
            </span>
          </div>

          <div style={styles.itemsList}>
            <div style={styles.listHeader}>
              <span>ITEM</span>
              <span style={{ textAlign: "center" }}>BOUGHT</span>
              <span style={{ textAlign: "center" }}>RETURN QTY</span>
              <span style={{ textAlign: "right" }}>REFUND</span>
            </div>

            {(sale.items || []).map((it) => {
              const qty = returnQtys[it.product_id] || 0;
              return (
                <div key={it.id} style={styles.itemRow}>
                  <div>
                    <div style={styles.itemName}>{it.product_name}</div>
                    <div style={styles.itemPrice}>{formatMoney(it.unit_price_cents)} each</div>
                  </div>
                  <div style={{ textAlign: "center", color: "#94a3b8" }}>
                    {it.quantity}
                  </div>
                  <div style={styles.qtyControl}>
                    <input
                      type="number"
                      min="0"
                      max={it.quantity}
                      value={qty}
                      onChange={(e) =>
                        handleQtyChange(it.product_id, it.quantity, parseInt(e.target.value) || 0)
                      }
                      style={styles.qtyInput}
                    />
                  </div>
                  <div style={{ textAlign: "right", fontWeight: 600, color: qty > 0 ? "#f59e0b" : "#64748b" }}>
                    {formatMoney(sale.subtotal_cents > 0
                      ? Math.round((it.line_total_cents * sale.total_cents * qty) /
                          (sale.subtotal_cents * it.quantity))
                      : 0)}
                  </div>
                </div>
              );
            })}
          </div>

          <div style={styles.field}>
            <label style={styles.label}>Refund Method</label>
            <select
              style={styles.select}
              value={refundMethod}
              onChange={(e) => {
                const method = e.target.value;
                if (method === "cash" || method === "card" || method === "mpesa" || method === "other") {
                  setRefundMethod(method);
                }
              }}
            >
              <option value="cash">Cash (active register shift required)</option>
              <option value="card">Card</option>
              <option value="mpesa">M-Pesa (manual reversal)</option>
              <option value="other">Other</option>
            </select>
          </div>

          <div style={styles.field}>
            <label style={styles.label}>Reason for Return</label>
            <select
              style={styles.select}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            >
              <option value="Customer return - defective or damaged">Customer return - defective or damaged</option>
              <option value="Customer return - wrong item purchased">Customer return - wrong item purchased</option>
              <option value="Customer return - changed mind / unsatisfied">Customer return - changed mind / unsatisfied</option>
              <option value="Billing error / cashier mistake">Billing error / cashier mistake</option>
              <option value="Expired or bad quality goods">Expired or bad quality goods</option>
            </select>
          </div>

          <div style={styles.totalRefundBar}>
            <span>TOTAL REFUND DUE:</span>
            <strong style={styles.refundAmount}>{formatMoney(totalRefundCents)}</strong>
          </div>

          {error && <div style={styles.errorBox}>{error}</div>}

          <div style={styles.footer}>
            <button type="button" style={styles.cancelBtn} onClick={onClose} disabled={submitting}>
              Cancel
            </button>
            <button
              type="submit"
              style={styles.submitBtn}
              disabled={submitting || selectedItems.length === 0}
            >
              {submitting ? "Processing..." : `Confirm Return (${formatMoney(totalRefundCents)})`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  modalBox: {
    backgroundColor: "#111827",
    border: "1px solid #1f2937",
    borderRadius: 16,
    width: "100%",
    maxWidth: 520,
    boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.7)",
    overflow: "hidden",
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "16px 20px",
    borderBottom: "1px solid #1f2937",
    backgroundColor: "#151e2e",
  },
  headerLeft: {
    display: "flex",
    alignItems: "center",
    gap: 10,
  },
  title: {
    fontSize: 15,
    fontWeight: 700,
    color: "#f8fafc",
  },
  subtitle: {
    fontSize: 12,
    color: "#94a3b8",
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    background: "#1f2937",
    color: "#9ca3af",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  body: {
    padding: 20,
    display: "flex",
    flexDirection: "column",
    gap: 14,
  },
  alertNotice: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    background: "rgba(245, 158, 11, 0.1)",
    border: "1px solid rgba(245, 158, 11, 0.25)",
    color: "#fcd34d",
    padding: "10px 12px",
    borderRadius: 8,
    fontSize: 12,
  },
  itemsList: {
    background: "#141c2c",
    borderRadius: 10,
    border: "1px solid #1e293b",
    overflow: "hidden",
  },
  listHeader: {
    display: "grid",
    gridTemplateColumns: "2fr 1fr 1fr 1fr",
    padding: "8px 12px",
    background: "#162032",
    fontSize: 11,
    fontWeight: 700,
    color: "#64748b",
  },
  itemRow: {
    display: "grid",
    gridTemplateColumns: "2fr 1fr 1fr 1fr",
    alignItems: "center",
    padding: "10px 12px",
    borderTop: "1px solid #1c2638",
    fontSize: 13,
  },
  itemName: {
    fontWeight: 600,
    color: "#f1f5f9",
  },
  itemPrice: {
    fontSize: 11,
    color: "#94a3b8",
  },
  qtyControl: {
    display: "flex",
    justifyContent: "center",
  },
  qtyInput: {
    width: 50,
    background: "#0b0f17",
    border: "1px solid #2d3e5b",
    color: "#fff",
    borderRadius: 6,
    padding: "4px 6px",
    textAlign: "center",
    fontSize: 13,
    fontWeight: 600,
  },
  field: {
    display: "flex",
    flexDirection: "column",
    gap: 4,
  },
  label: {
    fontSize: 12,
    fontWeight: 600,
    color: "#cbd5e1",
  },
  select: {
    background: "#141c2c",
    border: "1px solid #28374f",
    color: "#f8fafc",
    borderRadius: 8,
    padding: "9px 12px",
    fontSize: 13,
    outline: "none",
  },
  totalRefundBar: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    background: "#161f30",
    padding: "12px 16px",
    borderRadius: 8,
    border: "1px solid #233148",
    fontSize: 13,
    fontWeight: 600,
  },
  refundAmount: {
    fontSize: 18,
    color: "#f59e0b",
    fontFamily: "'JetBrains Mono', monospace",
  },
  errorBox: {
    background: "rgba(239, 68, 68, 0.15)",
    border: "1px solid rgba(239, 68, 68, 0.3)",
    color: "#f87171",
    padding: "8px 12px",
    borderRadius: 8,
    fontSize: 12,
  },
  footer: {
    display: "flex",
    justifyContent: "flex-end",
    gap: 10,
    marginTop: 6,
  },
  cancelBtn: {
    background: "#1e293b",
    color: "#cbd5e1",
    padding: "10px 16px",
    borderRadius: 8,
    fontSize: 13,
  },
  submitBtn: {
    background: "#f59e0b",
    color: "#000",
    fontWeight: 700,
    padding: "10px 18px",
    borderRadius: 8,
    fontSize: 13,
  },
};
