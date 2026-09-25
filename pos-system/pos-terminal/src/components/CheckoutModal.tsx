import React, { useState } from "react";
import { formatMoney } from "@/hooks/money";
import { PaymentMethod } from "@/types";
import {
  Banknote,
  CreditCard,
  Smartphone,
  Layers,
  X,
  User,
  Phone,
  FileText,
  Tag,
} from "lucide-react";

interface Props {
  totalCents: number;
  initialCustomerName?: string;
  initialCustomerPhone?: string;
  onClose: () => void;
  onConfirm: (payload: {
    paymentMethod: PaymentMethod;
    amountTenderedCents?: number;
    reference?: string;
    discountCents?: number;
    customerName?: string;
    customerPhone?: string;
    notes?: string;
  }) => Promise<void>;
}

const METHODS: { value: PaymentMethod; label: string; icon: any }[] = [
  { value: "cash", label: "Cash Till", icon: Banknote },
  { value: "mpesa", label: "M-Pesa", icon: Smartphone },
  { value: "card", label: "Credit / Debit", icon: CreditCard },
  { value: "other", label: "Split / Other", icon: Layers },
];

const QUICK_AMOUNTS = [10000, 20000, 50000, 100000, 200000]; // 100, 200, 500, 1000, 2000 KES

export default function CheckoutModal({
  totalCents,
  initialCustomerName = "",
  initialCustomerPhone = "",
  onClose,
  onConfirm,
}: Props) {
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [tenderedStr, setTenderedStr] = useState("");
  const [discountStr, setDiscountStr] = useState("");
  const [reference, setReference] = useState("");
  const [customerName, setCustomerName] = useState(initialCustomerName);
  const [customerPhone, setCustomerPhone] = useState(initialCustomerPhone);
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const discountCents = discountStr ? Math.round(parseFloat(discountStr) * 100) : 0;
  const payableCents = Math.max(0, totalCents - discountCents);

  const tenderedCents = tenderedStr
    ? Math.round(parseFloat(tenderedStr) * 100)
    : undefined;
  const changeCents =
    tenderedCents !== undefined ? tenderedCents - payableCents : undefined;

  async function handleComplete() {
    setSubmitting(true);
    setError(null);

    if (method === "cash" && tenderedCents !== undefined && tenderedCents < payableCents) {
      setError(`Amount tendered is less than total payable (${formatMoney(payableCents)})`);
      setSubmitting(false);
      return;
    }

    try {
      await onConfirm({
        paymentMethod: method,
        amountTenderedCents: tenderedCents,
        reference: reference.trim() || undefined,
        discountCents,
        customerName: customerName.trim() || undefined,
        customerPhone: customerPhone.trim() || undefined,
        notes: notes.trim() || undefined,
      });
    } catch (err: any) {
      setError(err?.response?.data?.error || "Transaction could not be completed.");
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-overlay">
      <div style={styles.modalBox}>
        <div style={styles.header}>
          <div>
            <h2 style={styles.title}>Complete Transaction</h2>
            <div style={styles.subtitle}>Select payment method and finalize checkout</div>
          </div>
          <button style={styles.closeBtn} onClick={onClose} disabled={submitting}>
            <X size={18} />
          </button>
        </div>

        <div style={styles.body}>
          {/* Total display bar */}
          <div style={styles.payableBar}>
            <div>
              <div style={styles.payableLabel}>TOTAL PAYABLE</div>
              {discountCents > 0 && (
                <div style={styles.originalTotal}>Original: {formatMoney(totalCents)}</div>
              )}
            </div>
            <div style={styles.payableAmount}>{formatMoney(payableCents)}</div>
          </div>

          {/* Payment Method Selector */}
          <div style={styles.methodGrid}>
            {METHODS.map((m) => {
              const Icon = m.icon;
              const isSelected = method === m.value;
              return (
                <button
                  key={m.value}
                  type="button"
                  style={{
                    ...styles.methodCard,
                    ...(isSelected ? styles.methodCardActive : {}),
                  }}
                  onClick={() => {
                    setMethod(m.value);
                    if (m.value === "cash" && !tenderedStr) {
                      setTenderedStr(String(payableCents / 100));
                    }
                  }}
                >
                  <Icon size={20} color={isSelected ? "#3b82f6" : "#94a3b8"} />
                  <span style={styles.methodLabel}>{m.label}</span>
                </button>
              );
            })}
          </div>

          {/* Method specific inputs */}
          {method === "cash" && (
            <div style={styles.cashSection}>
              <div style={styles.fieldRow}>
                <label style={styles.fieldLabel}>Amount Tendered (KES)</label>
                <input
                  type="number"
                  step="1"
                  style={styles.inputLarge}
                  placeholder={String(payableCents / 100)}
                  value={tenderedStr}
                  onChange={(e) => setTenderedStr(e.target.value)}
                  autoFocus
                />
              </div>

              {/* Quick bill denominations */}
              <div style={styles.quickButtons}>
                <button
                  type="button"
                  style={styles.quickBtn}
                  onClick={() => setTenderedStr(String(payableCents / 100))}
                >
                  Exact ({formatMoney(payableCents)})
                </button>
                {QUICK_AMOUNTS.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    style={styles.quickBtn}
                    onClick={() => setTenderedStr(String(amt / 100))}
                  >
                    +{formatMoney(amt)}
                  </button>
                ))}
              </div>

              {changeCents !== undefined && (
                <div
                  style={{
                    ...styles.changeBox,
                    ...(changeCents < 0 ? styles.changeDeficit : {}),
                  }}
                >
                  <span>{changeCents < 0 ? "Underpaid:" : "Change to Return:"}</span>
                  <strong>{formatMoney(Math.abs(changeCents))}</strong>
                </div>
              )}
            </div>
          )}

          {method === "mpesa" && (
            <div style={styles.methodDetail}>
              <label style={styles.fieldLabel}>M-Pesa Transaction Code / Ref</label>
              <input
                style={styles.input}
                placeholder="e.g. QHX892LK99"
                value={reference}
                onChange={(e) => setReference(e.target.value.toUpperCase())}
                autoFocus
              />
              <span style={styles.helpText}>Customer prompt sent or verify till code</span>
            </div>
          )}

          {method === "card" && (
            <div style={styles.methodDetail}>
              <label style={styles.fieldLabel}>Card Auth Code / Last 4 Digits</label>
              <input
                style={styles.input}
                placeholder="e.g. 8492 / Auth 0921"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                autoFocus
              />
            </div>
          )}

          {/* Optional Invoice & Customer info accordion */}
          <div style={styles.metaSection}>
            <div style={styles.metaRow}>
              <div style={{ flex: 1 }}>
                <label style={styles.smallLabel}>
                  <User size={12} style={{ marginRight: 4 }} />
                  Customer Name (Optional)
                </label>
                <input
                  style={styles.inputSmall}
                  placeholder="e.g. John Doe"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                />
              </div>
              <div style={{ flex: 1 }}>
                <label style={styles.smallLabel}>
                  <Phone size={12} style={{ marginRight: 4 }} />
                  Phone Number
                </label>
                <input
                  style={styles.inputSmall}
                  placeholder="+254..."
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                />
              </div>
            </div>

            <div style={styles.metaRow}>
              <div style={{ flex: 1 }}>
                <label style={styles.smallLabel}>
                  <Tag size={12} style={{ marginRight: 4 }} />
                  Special Discount (KES)
                </label>
                <input
                  type="number"
                  style={styles.inputSmall}
                  placeholder="0.00"
                  value={discountStr}
                  onChange={(e) => setDiscountStr(e.target.value)}
                />
              </div>
              <div style={{ flex: 1 }}>
                <label style={styles.smallLabel}>
                  <FileText size={12} style={{ marginRight: 4 }} />
                  Receipt Notes
                </label>
                <input
                  style={styles.inputSmall}
                  placeholder="e.g. Gift receipt"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>
            </div>
          </div>

          {error && <div style={styles.errorBox}>{error}</div>}
        </div>

        <div style={styles.footer}>
          <button style={styles.cancelBtn} onClick={onClose} disabled={submitting}>
            Cancel
          </button>
          <button
            style={styles.confirmBtn}
            onClick={handleComplete}
            disabled={submitting}
          >
            {submitting ? "Processing Sale..." : `Pay & Print Receipt (${formatMoney(payableCents)})`}
          </button>
        </div>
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
    maxWidth: 500,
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
  title: {
    fontSize: 16,
    fontWeight: 700,
    color: "#f8fafc",
  },
  subtitle: {
    fontSize: 12,
    color: "#94a3b8",
    marginTop: 2,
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
    padding: "20px",
    display: "flex",
    flexDirection: "column",
    gap: 16,
  },
  payableBar: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    background: "#161f30",
    border: "1px solid #233148",
    padding: "14px 18px",
    borderRadius: 12,
  },
  payableLabel: {
    fontSize: 11,
    fontWeight: 700,
    color: "#94a3b8",
    letterSpacing: "0.05em",
  },
  originalTotal: {
    fontSize: 11,
    color: "#ef4444",
    textDecoration: "line-through",
    marginTop: 2,
  },
  payableAmount: {
    fontSize: 26,
    fontWeight: 800,
    color: "#34d399",
    fontFamily: "'JetBrains Mono', monospace",
  },
  methodGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(4, 1fr)",
    gap: 8,
  },
  methodCard: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    padding: "12px 8px",
    borderRadius: 10,
    background: "#161f30",
    border: "1px solid #233148",
    color: "#94a3b8",
    gap: 6,
  },
  methodCardActive: {
    background: "#1e2c44",
    borderColor: "#3b82f6",
    color: "#60a5fa",
    boxShadow: "0 0 0 1px #3b82f6",
  },
  methodLabel: {
    fontSize: 12,
    fontWeight: 600,
  },
  cashSection: {
    display: "flex",
    flexDirection: "column",
    gap: 10,
    background: "#141c2c",
    padding: 14,
    borderRadius: 10,
    border: "1px solid #1e293b",
  },
  fieldRow: {
    display: "flex",
    flexDirection: "column",
    gap: 4,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: 600,
    color: "#cbd5e1",
  },
  inputLarge: {
    backgroundColor: "#0b0f17",
    border: "1px solid #28374f",
    borderRadius: 8,
    padding: "10px 14px",
    color: "#f8fafc",
    fontSize: 18,
    fontWeight: 700,
    fontFamily: "'JetBrains Mono', monospace",
    outline: "none",
  },
  input: {
    backgroundColor: "#0b0f17",
    border: "1px solid #28374f",
    borderRadius: 8,
    padding: "10px 14px",
    color: "#f8fafc",
    fontSize: 14,
    outline: "none",
    width: "100%",
    boxSizing: "border-box",
  },
  quickButtons: {
    display: "flex",
    gap: 6,
    flexWrap: "wrap",
  },
  quickBtn: {
    backgroundColor: "#1c2638",
    color: "#cbd5e1",
    border: "1px solid #2d3d57",
    padding: "6px 10px",
    borderRadius: 6,
    fontSize: 11,
    fontWeight: 600,
  },
  changeBox: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "10px 12px",
    borderRadius: 8,
    backgroundColor: "rgba(16, 185, 129, 0.15)",
    border: "1px solid rgba(16, 185, 129, 0.3)",
    color: "#34d399",
    fontSize: 14,
  },
  changeDeficit: {
    backgroundColor: "rgba(239, 68, 68, 0.15)",
    borderColor: "rgba(239, 68, 68, 0.3)",
    color: "#f87171",
  },
  methodDetail: {
    display: "flex",
    flexDirection: "column",
    gap: 6,
    background: "#141c2c",
    padding: 14,
    borderRadius: 10,
    border: "1px solid #1e293b",
  },
  helpText: {
    fontSize: 11,
    color: "#64748b",
  },
  metaSection: {
    borderTop: "1px solid #1e293b",
    paddingTop: 12,
    display: "flex",
    flexDirection: "column",
    gap: 10,
  },
  metaRow: {
    display: "flex",
    gap: 12,
  },
  smallLabel: {
    display: "flex",
    alignItems: "center",
    fontSize: 11,
    fontWeight: 600,
    color: "#94a3b8",
    marginBottom: 4,
  },
  inputSmall: {
    width: "100%",
    backgroundColor: "#0e1420",
    border: "1px solid #233148",
    borderRadius: 6,
    padding: "6px 10px",
    color: "#f1f5f9",
    fontSize: 12,
    outline: "none",
    boxSizing: "border-box",
  },
  errorBox: {
    backgroundColor: "rgba(239, 68, 68, 0.15)",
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
    padding: "16px 20px",
    backgroundColor: "#151e2e",
    borderTop: "1px solid #1f2937",
  },
  cancelBtn: {
    backgroundColor: "#1e293b",
    color: "#cbd5e1",
    padding: "10px 18px",
    borderRadius: 8,
    fontSize: 13,
    fontWeight: 500,
  },
  confirmBtn: {
    backgroundColor: "#10b981",
    color: "#ffffff",
    padding: "10px 22px",
    borderRadius: 8,
    fontSize: 14,
    fontWeight: 700,
    boxShadow: "0 4px 14px rgba(16, 185, 129, 0.4)",
  },
};
