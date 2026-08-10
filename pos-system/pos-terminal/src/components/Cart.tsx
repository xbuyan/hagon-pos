import { CartLine } from "@/types";
import { formatMoney } from "@/hooks/money";
import { useCartStore } from "@/store/cartStore";

interface Props {
  lines: CartLine[];
  onCheckout: () => void;
}

export default function Cart({ lines, onCheckout }: Props) {
  const incrementLine = useCartStore((s) => s.incrementLine);
  const removeLine = useCartStore((s) => s.removeLine);
  const subtotal = useCartStore((s) => s.subtotalCents());

  return (
    <div style={styles.wrap}>
      <h2 style={styles.title}>Current Sale</h2>

      <div style={styles.lines}>
        {lines.length === 0 && <p style={styles.empty}>Tap a product to add it</p>}
        {lines.map((line) => (
          <div key={line.product.id} style={styles.line}>
            <div style={styles.lineInfo}>
              <span style={styles.lineName}>{line.product.name}</span>
              <span style={styles.lineUnit}>{formatMoney(line.product.price_cents)} each</span>
            </div>
            <div style={styles.qtyControls}>
              <button style={styles.qtyBtn} onClick={() => incrementLine(line.product.id, -1)}>
                −
              </button>
              <span>{line.quantity}</span>
              <button style={styles.qtyBtn} onClick={() => incrementLine(line.product.id, 1)}>
                +
              </button>
            </div>
            <span style={styles.lineTotal}>
              {formatMoney(line.product.price_cents * line.quantity)}
            </span>
            <button style={styles.remove} onClick={() => removeLine(line.product.id)}>
              ×
            </button>
          </div>
        ))}
      </div>

      <div style={styles.footer}>
        <div style={styles.subtotalRow}>
          <span>Subtotal</span>
          <span>{formatMoney(subtotal)}</span>
        </div>
        <button style={styles.checkoutBtn} disabled={lines.length === 0} onClick={onCheckout}>
          Charge {formatMoney(subtotal)}
        </button>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  wrap: { display: "flex", flexDirection: "column", height: "100%" },
  title: { margin: "0 0 12px", fontSize: 16 },
  lines: { flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: 8 },
  empty: { color: "#94a3b8", fontSize: 13 },
  line: {
    display: "grid",
    gridTemplateColumns: "1fr auto auto auto",
    alignItems: "center",
    gap: 8,
    padding: "8px 4px",
    borderBottom: "1px solid #f1f5f9",
  },
  lineInfo: { display: "flex", flexDirection: "column" },
  lineName: { fontSize: 13, fontWeight: 600 },
  lineUnit: { fontSize: 11, color: "#94a3b8" },
  qtyControls: { display: "flex", alignItems: "center", gap: 6 },
  qtyBtn: {
    width: 24,
    height: 24,
    borderRadius: 6,
    border: "1px solid #cbd5e1",
    background: "#f8fafc",
    cursor: "pointer",
  },
  lineTotal: { fontSize: 13, fontWeight: 600, minWidth: 70, textAlign: "right" },
  remove: { border: "none", background: "none", color: "#dc2626", cursor: "pointer", fontSize: 16 },
  footer: { borderTop: "1px solid #e2e8f0", paddingTop: 12, marginTop: 12 },
  subtotalRow: { display: "flex", justifyContent: "space-between", fontSize: 15, marginBottom: 10 },
  checkoutBtn: {
    width: "100%",
    padding: 14,
    borderRadius: 10,
    border: "none",
    background: "#16a34a",
    color: "#fff",
    fontWeight: 700,
    fontSize: 15,
    cursor: "pointer",
  },
};
