import { useEffect, useState } from "react";
import { api } from "@/api/client";
import { Product } from "@/types";
import { useCartStore } from "@/store/cartStore";
import { useAuthStore } from "@/store/authStore";
import ProductGrid from "@/components/ProductGrid";
import Cart from "@/components/Cart";
import CheckoutModal from "@/components/CheckoutModal";

export default function POS() {
  const [products, setProducts] = useState<Product[]>([]);
  const [search, setSearch] = useState("");
  const [showCheckout, setShowCheckout] = useState(false);
  const [lastReceipt, setLastReceipt] = useState<string | null>(null);

  const lines = useCartStore((s) => s.lines);
  const addProduct = useCartStore((s) => s.addProduct);
  const clearCart = useCartStore((s) => s.clear);
  const subtotal = useCartStore((s) => s.subtotalCents());
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);

  useEffect(() => {
    loadProducts();
  }, []);

  async function loadProducts() {
    const res = await api.get<Product[]>("/products");
    setProducts(res.data);
  }

  async function handleConfirm(paymentMethod: string, amountTenderedCents?: number) {
    const res = await api.post("/sales", {
      items: lines.map((l) => ({ product_id: l.product.id, quantity: l.quantity })),
      payment_method: paymentMethod,
      amount_tendered_cents: amountTenderedCents,
      discount_cents: 0,
      tax_cents: 0,
    });

    // The Go receipt-printer service listens for new sales (e.g. via a queue
    // or by polling `printed=false`) and sends this receipt_no to the printer.
    setLastReceipt(res.data.receipt_no);
    setShowCheckout(false);
    clearCart();
    loadProducts(); // refresh stock counts
  }

  const filtered = products.filter((p) =>
    p.name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div style={styles.page}>
      <header style={styles.header}>
        <div>
          <h1 style={styles.brand}>POS Terminal</h1>
          <span style={styles.userTag}>
            {user?.name} · {user?.role}
          </span>
        </div>
        <div style={styles.headerActions}>
          <input
            style={styles.search}
            placeholder="Search products..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <button style={styles.logoutBtn} onClick={logout}>
            Log out
          </button>
        </div>
      </header>

      {lastReceipt && (
        <div style={styles.toast}>
          Sale complete — receipt {lastReceipt} sent to printer.
          <button style={styles.toastClose} onClick={() => setLastReceipt(null)}>
            ×
          </button>
        </div>
      )}

      <div style={styles.body}>
        <div style={styles.gridWrap}>
          <ProductGrid products={filtered} onSelect={addProduct} />
        </div>
        <div style={styles.cartWrap}>
          <Cart lines={lines} onCheckout={() => setShowCheckout(true)} />
        </div>
      </div>

      {showCheckout && (
        <CheckoutModal
          totalCents={subtotal}
          onClose={() => setShowCheckout(false)}
          onConfirm={handleConfirm}
        />
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: { display: "flex", flexDirection: "column", height: "100vh", background: "#f1f5f9" },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "14px 20px",
    background: "#fff",
    borderBottom: "1px solid #e2e8f0",
  },
  brand: { margin: 0, fontSize: 18 },
  userTag: { fontSize: 12, color: "#64748b" },
  headerActions: { display: "flex", gap: 10, alignItems: "center" },
  search: { padding: "8px 12px", borderRadius: 8, border: "1px solid #cbd5e1", width: 220 },
  logoutBtn: {
    padding: "8px 14px",
    borderRadius: 8,
    border: "1px solid #cbd5e1",
    background: "#fff",
    cursor: "pointer",
  },
  toast: {
    background: "#dcfce7",
    color: "#166534",
    padding: "8px 20px",
    display: "flex",
    justifyContent: "space-between",
    fontSize: 13,
  },
  toastClose: { border: "none", background: "none", cursor: "pointer", color: "#166534" },
  body: { flex: 1, display: "grid", gridTemplateColumns: "1fr 360px", gap: 16, padding: 16, overflow: "hidden" },
  gridWrap: { background: "#fff", borderRadius: 12, padding: 16, overflow: "hidden", display: "flex" },
  cartWrap: { background: "#fff", borderRadius: 12, padding: 16, overflow: "hidden" },
};
