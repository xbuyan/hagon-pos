import React, { useState } from "react";
import { formatMoney } from "@/hooks/money";
import { PaymentMethod } from "@/types";
import { getMpesaSTKStatus, startMpesaSTKPush } from "@/api/payments";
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
  taxCents: number;
  items: { product_id: string; quantity: number }[];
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
  taxCents,
  items,
  initialCustomerName = "",
  initialCustomerPhone = "",
  onClose,
  onConfirm,
}: Props) {
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [tenderedStr, setTenderedStr] = useState("");
  const [discountStr, setDiscountStr] = useState("");
  const [reference, setReference] = useState("");
  const [mpesaPhone, setMpesaPhone] = useState(initialCustomerPhone);
  const [mpesaTransactionId, setMpesaTransactionId] = useState<string | null>(null);
  const [mpesaMessage, setMpesaMessage] = useState("");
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
      let paymentReference = reference.trim() || undefined;
      if (method === "mpesa") {
        if (!mpesaPhone.trim()) {
          throw new Error("Enter the customer's M-Pesa phone number.");
        }
        if (payableCents % 100 !== 0) {
          throw new Error("M-Pesa STK Push requires a whole KES amount. Adjust the discount or use another payment method.");
        }

        let transactionId = mpesaTransactionId;
        if (!transactionId) {
          const response = await startMpesaSTKPush({
            phone: mpesaPhone.trim(),
            amount_cents: payableCents,
            items,
            discount_cents: discountCents,
            tax_cents: taxCents,
          });
          transactionId = response.transaction_id;
          setMpesaTransactionId(transactionId);
          setMpesaMessage(response.message || "STK prompt sent. Confirm it on the customer's phone.");
        }

        const expiresAt = Date.now() + 120_000;
        let paymentConfirmed = false;
        while (Date.now() < expiresAt) {
          await new Promise((resolve) => setTimeout(resolve, 2500));
          const status = await getMpesaSTKStatus(transactionId);
          if (status.status === "completed") {
            paymentReference = transactionId;
            paymentConfirmed = true;
            setMpesaMessage(
              status.receipt_number
                ? `Payment confirmed · M-Pesa receipt ${status.receipt_number}`
                : "M-Pesa payment confirmed."
            );
            break;
          }
          if (status.status === "failed") {
            setMpesaTransactionId(null);
            throw new Error(status.result_description || "M-Pesa payment was not completed.");
          }
          setMpesaMessage("Waiting for the customer to complete the M-Pesa prompt…");
        }

        if (!paymentConfirmed) {
          setSubmitting(false);
          setError("Still waiting for M-Pesa confirmation. Keep this checkout open and retry to check the same payment.");
          return;
        }
      }

      await onConfirm({
        paymentMethod: method,
        amountTenderedCents: tenderedCents,
        reference: paymentReference,
        discountCents,
        customerName: customerName.trim() || undefined,
        customerPhone: (method === "mpesa" ? mpesaPhone : customerPhone).trim() || undefined,
        notes: notes.trim() || undefined,
      });
    } catch (err: any) {
      setError(
        err?.response?.data?.error ||
          err?.message ||
          "Transaction could not be completed."
      );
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
          <button
            style={styles.closeBtn}
            onClick={onClose}
            disabled={submitting || !!mpesaTransactionId}
          >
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
                  <Icon size={20} color={isSelected ? "var(--hagon-red)" : "var(--hagon-text-muted)"} />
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
              <label style={styles.fieldLabel}>Customer M-Pesa Phone Number</label>
              <input
                style={styles.input}
                type="tel"
                inputMode="tel"
                placeholder="07xx xxx xxx"
                value={mpesaPhone}
                onChange={(e) => setMpesaPhone(e.target.value)}
                autoFocus
              />
              <span style={styles.helpText}>
                We will send a secure STK prompt and wait for server confirmation.
              </span>
              {mpesaMessage && (
                <span role="status" style={styles.helpText}>{mpesaMessage}</span>
              )}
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
          <button
            style={styles.cancelBtn}
            onClick={onClose}
            disabled={submitting || !!mpesaTransactionId}
          >
            Cancel
          </button>
          <button
            style={styles.confirmBtn}
            onClick={handleComplete}
            disabled={submitting}
          >
            {submitting
              ? method === "mpesa" ? "Waiting for M-Pesa..." : "Processing Sale..."
              : method === "mpesa"
              ? `Send STK Push (${formatMoney(payableCents)})`
              : `Pay & Print Receipt (${formatMoney(payableCents)})`}
          </button>
        </div>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  modalBox: {
    backgroundColor: "var(--hagon-surface-0)",
    border: "1px solid var(--hagon-border)",
    borderRadius: 10,
    width: "100%",
    maxWidth: 500,
    boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.9)",
    overflow: "hidden",
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "14px 18px",
    borderBottom: "1px solid var(--hagon-border)",
    backgroundColor: "var(--hagon-surface-2)",
  },
  title: {
    fontSize: 15,
    fontWeight: 800,
    color: "var(--hagon-text-main)",
    letterSpacing: "0.02em",
  },
  subtitle: {
    fontSize: 11,
    color: "var(--hagon-text-dark)",
    marginTop: 2,
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 6,
    background: "var(--hagon-surface-3)",
    border: "none",
    color: "var(--hagon-text-muted)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
  },
  body: {
    padding: "18px",
    display: "flex",
    flexDirection: "column",
    gap: 14,
  },
  payableBar: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    background: "var(--hagon-surface-2)",
    border: "1px solid var(--hagon-border)",
    padding: "12px 16px",
    borderRadius: 8,
  },
  payableLabel: {
    fontSize: 10.5,
    fontWeight: 800,
    color: "var(--hagon-text-dark)",
    letterSpacing: "0.06em",
  },
  originalTotal: {
    fontSize: 11,
    color: "var(--hagon-red-hover)",
    textDecoration: "line-through",
    marginTop: 2,
  },
  payableAmount: {
    fontSize: 24,
    fontWeight: 900,
    color: "var(--hagon-red-hover)",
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
    padding: "10px 6px",
    borderRadius: 6,
    background: "var(--hagon-surface-2)",
    border: "1px solid var(--hagon-border)",
    color: "var(--hagon-text-muted)",
    gap: 6,
    cursor: "pointer",
  },
  methodCardActive: {
    background: "rgba(220, 38, 38, 0.15)",
    borderColor: "var(--hagon-red-hover)",
    color: "var(--hagon-red-hover)",
    boxShadow: "0 0 0 1px #ef4444",
  },
  methodLabel: {
    fontSize: 11.5,
    fontWeight: 700,
  },
  cashSection: {
    display: "flex",
    flexDirection: "column",
    gap: 10,
    background: "var(--hagon-surface-2)",
    padding: 12,
    borderRadius: 8,
    border: "1px solid var(--hagon-border)",
  },
  fieldRow: {
    display: "flex",
    flexDirection: "column",
    gap: 4,
  },
  fieldLabel: {
    fontSize: 11.5,
    fontWeight: 700,
    color: "var(--hagon-text-muted)",
  },
  inputLarge: {
    backgroundColor: "var(--hagon-bg)",
    border: "1px solid var(--hagon-border)",
    borderRadius: 6,
    padding: "10px 14px",
    color: "var(--hagon-text-main)",
    fontSize: 17,
    fontWeight: 800,
    fontFamily: "'JetBrains Mono', monospace",
    outline: "none",
  },
  input: {
    backgroundColor: "var(--hagon-bg)",
    border: "1px solid var(--hagon-border)",
    borderRadius: 6,
    padding: "9px 12px",
    color: "var(--hagon-text-main)",
    fontSize: 13,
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
    backgroundColor: "var(--hagon-surface-3)",
    color: "var(--hagon-text-main)",
    border: "1px solid var(--hagon-border-strong)",
    padding: "5px 10px",
    borderRadius: 4,
    fontSize: 11,
    fontWeight: 700,
    cursor: "pointer",
    fontFamily: "'JetBrains Mono', monospace",
  },
  changeBox: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "8px 12px",
    borderRadius: 6,
    backgroundColor: "rgba(34, 197, 94, 0.12)",
    border: "1px solid rgba(34, 197, 94, 0.3)",
    color: "#4ade80",
    fontSize: 13,
    fontFamily: "'JetBrains Mono', monospace",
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
    background: "var(--hagon-surface-2)",
    padding: 12,
    borderRadius: 8,
    border: "1px solid var(--hagon-border)",
  },
  helpText: {
    fontSize: 11,
    color: "var(--hagon-text-dark)",
  },
  metaSection: {
    borderTop: "1px solid var(--hagon-border)",
    paddingTop: 10,
    display: "flex",
    flexDirection: "column",
    gap: 8,
  },
  metaRow: {
    display: "flex",
    gap: 10,
  },
  smallLabel: {
    display: "flex",
    alignItems: "center",
    fontSize: 10.5,
    fontWeight: 700,
    color: "var(--hagon-text-dark)",
    marginBottom: 4,
  },
  inputSmall: {
    width: "100%",
    backgroundColor: "var(--hagon-bg)",
    border: "1px solid var(--hagon-border)",
    borderRadius: 6,
    padding: "6px 8px",
    color: "var(--hagon-text-main)",
    fontSize: 12,
    outline: "none",
    boxSizing: "border-box",
  },
  errorBox: {
    backgroundColor: "rgba(239, 68, 68, 0.15)",
    border: "1px solid rgba(239, 68, 68, 0.3)",
    color: "#f87171",
    padding: "8px 12px",
    borderRadius: 6,
    fontSize: 12,
  },
  footer: {
    display: "flex",
    justifyContent: "flex-end",
    gap: 10,
    padding: "14px 18px",
    backgroundColor: "var(--hagon-surface-2)",
    borderTop: "1px solid var(--hagon-border)",
  },
  cancelBtn: {
    backgroundColor: "var(--hagon-surface-3)",
    color: "var(--hagon-text-main)",
    padding: "9px 16px",
    borderRadius: 6,
    fontSize: 12.5,
    fontWeight: 600,
    border: "none",
    cursor: "pointer",
  },
  confirmBtn: {
    backgroundColor: "var(--hagon-red)",
    color: "var(--hagon-text-pure)",
    padding: "9px 20px",
    borderRadius: 6,
    fontSize: 13.5,
    fontWeight: 800,
    border: "1px solid #ef4444",
    boxShadow: "0 4px 14px rgba(220, 38, 38, 0.4)",
    cursor: "pointer",
  },
};
