import { Product } from "@/types";
import { formatMoney } from "@/hooks/money";

interface Props {
  products: Product[];
  onSelect: (product: Product) => void;
}

export default function ProductGrid({ products, onSelect }: Props) {
  return (
    <div style={styles.grid}>
      {products.map((p) => (
        <button
          key={p.id}
          style={{ ...styles.card, opacity: p.stock_qty <= 0 ? 0.4 : 1 }}
          onClick={() => onSelect(p)}
          disabled={p.stock_qty <= 0}
        >
          <span style={styles.name}>{p.name}</span>
          <span style={styles.price}>{formatMoney(p.price_cents)}</span>
          <span style={styles.stock}>{p.stock_qty} in stock</span>
        </button>
      ))}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))",
    gap: 12,
    overflowY: "auto",
    padding: 4,
  },
  card: {
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-start",
    gap: 4,
    padding: 12,
    borderRadius: 10,
    border: "1px solid #e2e8f0",
    background: "#fff",
    cursor: "pointer",
    textAlign: "left",
  },
  name: { fontWeight: 600, fontSize: 14 },
  price: { fontSize: 15, color: "#0f172a" },
  stock: { fontSize: 11, color: "#94a3b8" },
};
