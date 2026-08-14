import { Product } from "@/types";
import { formatMoney } from "@/hooks/money";
import styles from "../styles/ProductGrid.module.css";

interface Props {
  products: Product[];
  onSelect: (product: Product) => void;
}

export default function ProductGrid({ products, onSelect }: Props) {
  return (
    <div className={styles.grid}>
      {products.map((p) => (
        <button
          key={p.id}
          className={styles.card}
          onClick={() => onSelect(p)}
          disabled={p.stock_qty <= 0}
        >
          <span className={styles.name}>{p.name}</span>
          <span className={styles.price}>{formatMoney(p.price_cents)}</span>
          <span className={styles.stock}>{p.stock_qty} in stock</span>
        </button>
      ))}
    </div>
  );
}