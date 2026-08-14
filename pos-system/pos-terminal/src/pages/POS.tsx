import { useEffect, useState } from "react";
import { api } from "@/api/client";
import { Product } from "@/types";
import { useCartStore } from "@/store/cartStore";
import { useAuthStore } from "@/store/authStore";
import ProductGrid from "@/components/ProductGrid";
import Cart from "@/components/Cart";
import CheckoutModal from "@/components/CheckoutModal";
import styles from "../styles/pos.module.css";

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

  async function handleConfirm(
    paymentMethod: string,
    amountTenderedCents?: number
  ) {
    const total = subtotal;

    const res = await api.post("/sales", {
      items: lines.map((l) => ({
        product_id: l.product.id,
        quantity: l.quantity,
      })),

      payments: [
        {
          method: paymentMethod,
          amount_cents:
            paymentMethod === "cash" ? amountTenderedCents ?? 0 : total,
          reference: "",
        },
      ],

      amount_tendered_cents:
        paymentMethod === "cash" ? amountTenderedCents : undefined,

      discount_cents: 0,
      tax_cents: 0,
    });

    setLastReceipt(res.data.receipt_no);
    setShowCheckout(false);
    clearCart();
    loadProducts();
  }

  const filtered = products.filter((p) =>
    p.name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1 className={styles.brand}>POS Terminal</h1>
          <span className={styles.userTag}>
            {user?.name} · {user?.role}
          </span>
        </div>
        <div className={styles.headerActions}>
          <input
            className={styles.search}
            placeholder="Search products..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <button className={styles.logoutBtn} onClick={logout}>
            Log out
          </button>
        </div>
      </header>

      {lastReceipt && (
        <div className={styles.toast}>
          Sale complete — receipt {lastReceipt} sent to printer.
          <button
            className={styles.toastClose}
            onClick={() => setLastReceipt(null)}
          >
            ×
          </button>
        </div>
      )}

      <div className={styles.body}>
        <div className={styles.gridWrap}>
          <ProductGrid products={filtered} onSelect={addProduct} />
        </div>
        <div className={styles.cartWrap}>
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