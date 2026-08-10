import { useState } from "react";
import { formatMoney } from "@/hooks/money";

interface Props {
  totalCents: number;
  onClose: () => void;
  onConfirm: (paymentMethod: string, amountTenderedCents?: number) => Promise<void>;
}

const METHODS = [
  { value: "cash", label: "Cash" },
  { value: "card", label: "Card" },
  { value: "mpesa", label: "M-Pesa" },
  { value: "other", label: "Other" },
];

export default function CheckoutModal({ totalCents, onClose, onConfirm }: Props) {
  const [method, setMethod] = useState("cash");
  const [tendered, setTendered] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const tenderedCents = tendered ? Math.round(parseFloat(tendered) * 100) : undefined;
  const change = tenderedCents !== undefined ? tenderedCents - totalCents : undefined;

  async function handleConfirm() {
    setSubmitting(true);
    setError(null);
    try {
      await onConfirm(method, tenderedCents);
    } catch (err: any) {
      setError(err.response?.data?.error || "Checkout failed");
      setSubmitting(false);
    }
  }

  return (
    <div style={styles.overlay}>
      <div style={styles.modal}>
        <h2 style={styles.title}>Checkout</h2>
        <p style={styles.total}>{formatMoney(totalCents)}</p>

        <div style={styles.methods}>
          {METHODS.map((m) => (
            <button
              key={m.value}
              style={{
                ...styles.methodBtn,
                ...(method === m.value ? styles.methodBtnActive : {}),
              }}
              onClick={() => setMethod(m.value)}
            >
              {m.label}
            </button>
          ))}
        </div>

        {method === "cash" && (
          <div style={styles.tenderedWrap}>
            <label style={styles.label}>Amount tendered</label>
            <input
              type="number"
              style={styles.input}
              value={tendered}
              onChange={(e) => setTendered(e.target.value)}
              placeholder="0.00"
            />
            {change !== undefined && (
              <p style={styles.change}>
                Change: {formatMoney(change < 0 ? 0 : change)}
              </p>
            )}
          </div>
        )}

        {error && <p style={styles.error}>{error}</p>}

        <div style={styles.actions}>
          <button style={styles.cancelBtn} onClick={onClose} disabled={submitting}>
            Cancel
          </button>
          <button style={styles.confirmBtn} onClick={handleConfirm} disabled={submitting}>
            {submitting ? "Processing..." : "Confirm & Print"}
          </button>
        </div>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  overlay: {
    position: "fixed",
    inset: 0,
    background: "rgba(15,23,42,0.5)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 50,
  },
  modal: { background: "#fff", borderRadius: 14, padding: 28, width: 360 },
  title: { margin: 0, fontSize: 18 },
  total: { fontSize: 32, fontWeight: 700, margin: "8px 0 20px" },
  methods: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 16 },
  methodBtn: {
    padding: 12,
    borderRadius: 8,
    border: "1px solid #cbd5e1",
    background: "#f8fafc",
    cursor: "pointer",
    fontWeight: 600,
  },
  methodBtnActive: { background: "#0f172a", color: "#fff", borderColor: "#0f172a" },
  tenderedWrap: { marginBottom: 12 },
  label: { fontSize: 13, fontWeight: 600 },
  input: {
    width: "100%",
    padding: "10px 12px",
    borderRadius: 8,
    border: "1px solid #cbd5e1",
    marginTop: 6,
    fontSize: 15,
    boxSizing: "border-box",
  },
  change: { fontSize: 14, marginTop: 8, color: "#16a34a", fontWeight: 600 },
  error: { color: "#dc2626", fontSize: 13 },
  actions: { display: "flex", gap: 8, marginTop: 16 },
  cancelBtn: {
    flex: 1,
    padding: 12,
    borderRadius: 8,
    border: "1px solid #cbd5e1",
    background: "#fff",
    cursor: "pointer",
  },
  confirmBtn: {
    flex: 2,
    padding: 12,
    borderRadius: 8,
    border: "none",
    background: "#16a34a",
    color: "#fff",
    fontWeight: 700,
    cursor: "pointer",
  },
};
