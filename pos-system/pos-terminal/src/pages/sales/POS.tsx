import React, { useEffect, useState, useRef } from "react";
import { Product, Category, Sale, PaymentMethod } from "@/types";
import { DataService } from "@/api/dataService";
import { OfflineEngine } from "@/api/offlineEngine";
import { useCartStore } from "@/store/cartStore";
import { formatMoney } from "@/hooks/money";
import CheckoutModal from "@/features/pos/components/CheckoutModal";
import ReceiptModal from "@/features/invoices/components/ReceiptModal";
import {
  Search,
  Barcode,
  Plus,
  Minus,
  Trash2,
  PauseCircle,
  PlayCircle,
  Package,
} from "lucide-react";

export default function POS() {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedCatId, setSelectedCatId] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  const [showCheckout, setShowCheckout] = useState(false);
  const [completedSale, setCompletedSale] = useState<Sale | null>(null);

  const barcodeInputRef = useRef<HTMLInputElement>(null);

  // Cart store
  const {
    lines,
    customerName,
    customerPhone,
    heldCarts,
    addProduct,
    incrementLine,
    removeLine,
    clear,
    holdCart,
    recallCart,
    subtotalCents,
    taxCents,
    totalCents,
  } = useCartStore();

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    setLoading(true);
    const [pList, cList] = await Promise.all([
      DataService.getProducts(false), // only active
      DataService.getCategories(),
    ]);
    setProducts(pList);
    setCategories(cList);
    setLoading(false);
  }

  // Handle barcode / fast search enter
  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && search.trim()) {
      const query = search.trim().toLowerCase();
      // Match barcode exactly or SKU
      const matched = products.find(
        (p) =>
          (p.barcode && p.barcode.toLowerCase() === query) ||
          p.sku.toLowerCase() === query ||
          p.name.toLowerCase() === query
      );
      if (matched && matched.stock_qty > 0) {
        addProduct(matched);
        setSearch("");
      }
    }
  };

  const handleCheckoutConfirm = async (payload: {
    paymentMethod: PaymentMethod;
    amountTenderedCents?: number;
    reference?: string;
    discountCents?: number;
    customerName?: string;
    customerPhone?: string;
    notes?: string;
  }) => {
    const saleData = {
      items: lines.map((l) => ({
        product_id: l.product.id,
        quantity: l.quantity,
      })),
      payments: [
        {
          method: payload.paymentMethod,
          amount_cents: totalCents() - (payload.discountCents || 0),
          reference: payload.reference,
        },
      ],
      terminal_id: OfflineEngine.getTerminalId(),
      amount_tendered_cents: payload.amountTenderedCents,
      discount_cents: payload.discountCents || 0,
      tax_cents: taxCents(),
      customer_name: payload.customerName || customerName,
      customer_phone: payload.customerPhone || customerPhone,
      notes: payload.notes,
    };

    const created = await DataService.createSale(saleData);
    setCompletedSale(created);
    setShowCheckout(false);
    clear();
    // Refresh products to show updated stock immediately
    loadData();
  };

  const filteredProducts = products.filter((p) => {
    const matchCat = selectedCatId === "all" || p.category_id === selectedCatId;
    const query = search.toLowerCase();
    const matchSearch =
      !search ||
      p.name.toLowerCase().includes(query) ||
      p.sku.toLowerCase().includes(query) ||
      (p.barcode && p.barcode.includes(query));
    return matchCat && matchSearch;
  });

  return (
    <div style={styles.posContainer} className="pos-page">
      {/* LEFT: Catalog and Product Selection */}
      <div style={styles.catalogSection}>
        {/* Search & Barcode bar */}
        <div style={styles.searchBarRow}>
          <div style={styles.searchInputWrap}>
            <Search size={18} color="#94a3b8" style={{ marginLeft: 12 }} />
            <input
              ref={barcodeInputRef}
              style={styles.searchInput}
              placeholder="Search by product name, SKU, or scan barcode (Enter to add)..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              autoFocus
            />
            <div style={styles.barcodeIndicator} title="Barcode Scanner Ready">
              <Barcode size={18} color="#60a5fa" />
              <span>SCAN</span>
            </div>
          </div>
        </div>

        {/* Category Pills */}
        <div style={styles.categoryPills}>
          <button
            style={{
              ...styles.catPill,
              ...(selectedCatId === "all" ? styles.catPillActive : {}),
            }}
            onClick={() => setSelectedCatId("all")}
          >
            All Items ({products.length})
          </button>
          {categories.map((c) => {
            const count = products.filter((p) => p.category_id === c.id).length;
            return (
              <button
                key={c.id}
                style={{
                  ...styles.catPill,
                  ...(selectedCatId === c.id ? styles.catPillActive : {}),
                }}
                onClick={() => setSelectedCatId(c.id)}
              >
                {c.name} ({count})
              </button>
            );
          })}
        </div>

        {/* Products Grid */}
        <div style={styles.gridWrap}>
          {loading ? (
            <div style={styles.loadingBox}>Loading catalog...</div>
          ) : filteredProducts.length === 0 ? (
            <div style={styles.emptyGrid}>
              <Package size={36} color="#64748b" />
              <p>No products matched your search or category filter.</p>
            </div>
          ) : (
            <div style={styles.productGrid}>
              {filteredProducts.map((p) => {
                const isOutOfStock = p.stock_qty <= 0;
                const isLowStock = p.stock_qty > 0 && p.stock_qty <= p.reorder_level;

                return (
                  <button
                    key={p.id}
                    disabled={isOutOfStock}
                    style={{
                      ...styles.productCard,
                      ...(isOutOfStock ? styles.productCardDisabled : {}),
                    }}
                    onClick={() => addProduct(p)}
                  >
                    <div style={styles.cardHeader}>
                      <span style={styles.cardSku}>{p.sku}</span>
                      {isOutOfStock ? (
                        <span style={styles.outOfStockBadge}>Sold Out</span>
                      ) : isLowStock ? (
                        <span style={styles.lowStockBadge}>{p.stock_qty} left</span>
                      ) : (
                        <span style={styles.inStockBadge}>{p.stock_qty} in stock</span>
                      )}
                    </div>

                    <div style={styles.cardName}>{p.name}</div>

                    <div style={styles.cardFooter}>
                      <span style={styles.cardPrice}>{formatMoney(p.price_cents)}</span>
                      <span style={styles.cardUnit}>/{p.unit || "pcs"}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* RIGHT: Till Register Cart */}
      <div style={styles.cartSection}>
        {/* Cart Header */}
        <div style={styles.cartHeader}>
          <div>
            <div style={styles.cartTitle}>Current Register</div>
            <div style={styles.cartSubtitle}>
              {lines.reduce((s, l) => s + l.quantity, 0)} items in sale
            </div>
          </div>

          <div style={styles.cartHeaderActions}>
            {heldCarts.length > 0 && (
              <div style={styles.heldIndicator} title="Carts on hold">
                <PauseCircle size={14} color="#f59e0b" />
                <span>{heldCarts.length} Held</span>
              </div>
            )}
            <button
              style={styles.cartIconBtn}
              onClick={holdCart}
              disabled={lines.length === 0}
              title="Hold Cart"
            >
              <PauseCircle size={16} />
            </button>
            <button
              style={styles.cartIconBtn}
              onClick={clear}
              disabled={lines.length === 0}
              title="Clear Cart"
            >
              <Trash2 size={16} color="#ef4444" />
            </button>
          </div>
        </div>

        {/* Held Carts Bar (if any held) */}
        {heldCarts.length > 0 && (
          <div style={styles.heldBar}>
            <span style={{ fontSize: 11, color: "#f59e0b", fontWeight: 600 }}>HELD:</span>
            {heldCarts.map((h) => (
              <button
                key={h.id}
                style={styles.recallBtn}
                onClick={() => recallCart(h.id)}
              >
                <PlayCircle size={12} />
                <span>{h.customerName} ({h.heldAt})</span>
              </button>
            ))}
          </div>
        )}

        {/* Cart Line Items */}
        <div style={styles.linesList}>
          {lines.length === 0 ? (
            <div style={styles.emptyCart}>
              <div style={styles.emptyCartIcon}>
                <Barcode size={32} color="#475569" />
              </div>
              <div style={{ fontWeight: 600, color: "#94a3b8" }}>Register is Empty</div>
              <div style={{ fontSize: 12, color: "#64748b", marginTop: 4 }}>
                Tap products on the left or scan barcodes to begin sale
              </div>
            </div>
          ) : (
            lines.map((line) => (
              <div key={line.product.id} style={styles.lineItem}>
                <div style={styles.lineInfo}>
                  <div style={styles.lineName}>{line.product.name}</div>
                  <div style={styles.lineUnitPrice}>
                    {formatMoney(line.product.price_cents)} /{line.product.unit || "pcs"}
                  </div>
                </div>

                {/* Stepper */}
                <div style={styles.stepper}>
                  <button
                    style={styles.stepBtn}
                    onClick={() => incrementLine(line.product.id, -1)}
                  >
                    <Minus size={13} />
                  </button>
                  <span style={styles.stepQty}>{line.quantity}</span>
                  <button
                    style={styles.stepBtn}
                    onClick={() => incrementLine(line.product.id, 1)}
                    disabled={line.quantity >= line.product.stock_qty}
                  >
                    <Plus size={13} />
                  </button>
                </div>

                <div style={styles.lineTotal}>
                  {formatMoney(line.product.price_cents * line.quantity)}
                </div>

                <button
                  style={styles.lineRemoveBtn}
                  onClick={() => removeLine(line.product.id)}
                  title="Remove item"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))
          )}
        </div>

        {/* Cart Footer */}
        <div style={styles.cartFooter}>
          <div style={styles.subtotalRow}>
            <span>Subtotal</span>
            <span>{formatMoney(subtotalCents())}</span>
          </div>
          <div style={styles.taxRow}>
            <span>VAT Included (16%)</span>
            <span>{formatMoney(taxCents())}</span>
          </div>

          <div style={styles.totalRow}>
            <span style={{ fontSize: 15 }}>Grand Total</span>
            <span style={styles.grandTotalText}>{formatMoney(totalCents())}</span>
          </div>

          <button
            style={{
              ...styles.chargeBtn,
              ...(lines.length === 0 ? styles.chargeBtnDisabled : {}),
            }}
            disabled={lines.length === 0}
            onClick={() => setShowCheckout(true)}
          >
            <span>CHARGE {formatMoney(totalCents())}</span>
          </button>
        </div>
      </div>

      {/* Checkout Modal */}
      {showCheckout && (
        <CheckoutModal
          totalCents={totalCents()}
          taxCents={taxCents()}
          items={lines.map((line) => ({
            product_id: line.product.id,
            quantity: line.quantity,
          }))}
          initialCustomerName={customerName}
          initialCustomerPhone={customerPhone}
          onClose={() => setShowCheckout(false)}
          onConfirm={handleCheckoutConfirm}
        />
      )}

      {/* Receipt Modal */}
      {completedSale && (
        <ReceiptModal
          sale={completedSale}
          onClose={() => setCompletedSale(null)}
          onNewSale={() => {
            setCompletedSale(null);
            clear();
          }}
        />
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  posContainer: {
    display: "flex",
    height: "100%",
    backgroundColor: "#09090b",
  },
  catalogSection: {
    flex: 1,
    display: "flex",
    flexDirection: "column",
    padding: "16px 20px",
    overflowY: "auto",
    borderRight: "1px solid var(--hagon-border)",
  },
  searchBarRow: {
    marginBottom: 12,
  },
  searchInputWrap: {
    display: "flex",
    alignItems: "center",
    backgroundColor: "#18181b",
    border: "1px solid var(--hagon-border)",
    borderRadius: 8,
    overflow: "hidden",
  },
  searchInput: {
    flex: 1,
    backgroundColor: "transparent",
    border: "none",
    color: "#f4f4f5",
    padding: "11px 14px",
    fontSize: 13.5,
    outline: "none",
  },
  barcodeIndicator: {
    display: "flex",
    alignItems: "center",
    gap: 5,
    backgroundColor: "rgba(220, 38, 38, 0.15)",
    padding: "5px 10px",
    marginRight: 8,
    borderRadius: 6,
    fontSize: 11,
    fontWeight: 800,
    color: "#ef4444",
    letterSpacing: "0.05em",
    fontFamily: "'JetBrains Mono', monospace",
  },
  categoryPills: {
    display: "flex",
    gap: 8,
    overflowX: "auto",
    paddingBottom: 8,
    marginBottom: 12,
  },
  catPill: {
    backgroundColor: "#18181b",
    border: "1px solid var(--hagon-border)",
    color: "#a1a1aa",
    padding: "6px 14px",
    borderRadius: 6,
    fontSize: 12.5,
    fontWeight: 600,
    whiteSpace: "nowrap",
    cursor: "pointer",
  },
  catPillActive: {
    backgroundColor: "#dc2626",
    borderColor: "#ef4444",
    color: "#ffffff",
    fontWeight: 700,
    boxShadow: "0 2px 10px rgba(220, 38, 38, 0.4)",
  },
  gridWrap: {
    flex: 1,
    overflowY: "auto",
  },
  productGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))",
    gap: 12,
  },
  productCard: {
    backgroundColor: "#121215",
    border: "1px solid var(--hagon-border)",
    borderRadius: 8,
    padding: "12px",
    display: "flex",
    flexDirection: "column",
    justifyContent: "space-between",
    textAlign: "left",
    minHeight: 120,
    cursor: "pointer",
    transition: "all 0.15s ease",
  },
  productCardDisabled: {
    opacity: 0.4,
    cursor: "not-allowed",
    backgroundColor: "#0d0d10",
  },
  cardHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  cardSku: {
    fontSize: 10,
    fontFamily: "'JetBrains Mono', monospace",
    color: "#71717a",
    fontWeight: 700,
  },
  inStockBadge: {
    fontSize: 10,
    fontWeight: 700,
    color: "#22c55e",
    background: "rgba(34, 197, 94, 0.12)",
    padding: "2px 6px",
    borderRadius: 4,
    fontFamily: "'JetBrains Mono', monospace",
  },
  lowStockBadge: {
    fontSize: 10,
    fontWeight: 700,
    color: "#eab308",
    background: "rgba(234, 179, 8, 0.12)",
    padding: "2px 6px",
    borderRadius: 4,
    fontFamily: "'JetBrains Mono', monospace",
  },
  outOfStockBadge: {
    fontSize: 10,
    fontWeight: 700,
    color: "#ef4444",
    background: "rgba(239, 68, 68, 0.15)",
    padding: "2px 6px",
    borderRadius: 4,
    fontFamily: "'JetBrains Mono', monospace",
  },
  cardName: {
    fontSize: 13,
    fontWeight: 700,
    color: "#f4f4f5",
    lineHeight: 1.3,
    marginBottom: 8,
  },
  cardFooter: {
    display: "flex",
    alignItems: "baseline",
    gap: 4,
  },
  cardPrice: {
    fontSize: 14.5,
    fontWeight: 800,
    color: "#f4f4f5",
    fontFamily: "'JetBrains Mono', monospace",
  },
  cardUnit: {
    fontSize: 10.5,
    color: "#71717a",
    fontWeight: 600,
  },
  cartSection: {
    width: 380,
    display: "flex",
    flexDirection: "column",
    backgroundColor: "#121215",
    padding: "16px 18px",
    flexShrink: 0,
    borderLeft: "1px solid var(--hagon-border)",
  },
  cartHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    paddingBottom: 12,
    borderBottom: "1px solid var(--hagon-border)",
  },
  cartTitle: {
    fontSize: 15,
    fontWeight: 800,
    color: "#f4f4f5",
    letterSpacing: "0.02em",
  },
  cartSubtitle: {
    fontSize: 10.5,
    color: "#71717a",
  },
  cartHeaderActions: {
    display: "flex",
    alignItems: "center",
    gap: 6,
  },
  heldIndicator: {
    display: "flex",
    alignItems: "center",
    gap: 4,
    fontSize: 11,
    fontWeight: 700,
    color: "#ef4444",
    background: "rgba(239, 68, 68, 0.15)",
    padding: "4px 8px",
    borderRadius: 4,
  },
  cartIconBtn: {
    width: 32,
    height: 32,
    borderRadius: 6,
    background: "#18181b",
    border: "1px solid var(--hagon-border)",
    color: "#a1a1aa",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
  },
  heldBar: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "8px 0",
    overflowX: "auto",
    borderBottom: "1px solid var(--hagon-border)",
  },
  recallBtn: {
    display: "flex",
    alignItems: "center",
    gap: 4,
    background: "#18181b",
    color: "#ef4444",
    border: "1px solid var(--hagon-border)",
    padding: "4px 8px",
    borderRadius: 4,
    fontSize: 11,
    fontWeight: 700,
    whiteSpace: "nowrap",
    cursor: "pointer",
  },
  linesList: {
    flex: 1,
    overflowY: "auto",
    padding: "12px 0",
    display: "flex",
    flexDirection: "column",
    gap: 8,
  },
  emptyCart: {
    height: "100%",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    textAlign: "center",
    padding: 20,
  },
  emptyCartIcon: {
    width: 52,
    height: 52,
    borderRadius: 10,
    background: "#18181b",
    border: "1px solid var(--hagon-border)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  lineItem: {
    display: "flex",
    alignItems: "center",
    padding: "9px 10px",
    borderRadius: 6,
    background: "#18181b",
    border: "1px solid var(--hagon-border)",
    gap: 8,
  },
  lineInfo: {
    flex: 1,
  },
  lineName: {
    fontSize: 12.5,
    fontWeight: 700,
    color: "#f4f4f5",
  },
  lineUnitPrice: {
    fontSize: 10.5,
    color: "#71717a",
    fontFamily: "'JetBrains Mono', monospace",
  },
  stepper: {
    display: "flex",
    alignItems: "center",
    backgroundColor: "#09090b",
    borderRadius: 6,
    border: "1px solid var(--hagon-border)",
  },
  stepBtn: {
    width: 24,
    height: 24,
    background: "transparent",
    color: "#a1a1aa",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    border: "none",
    cursor: "pointer",
  },
  stepQty: {
    width: 24,
    textAlign: "center",
    fontSize: 12,
    fontWeight: 800,
    color: "#fff",
    fontFamily: "'JetBrains Mono', monospace",
  },
  lineTotal: {
    fontSize: 12.5,
    fontWeight: 800,
    color: "#f4f4f5",
    fontFamily: "'JetBrains Mono', monospace",
    minWidth: 65,
    textAlign: "right",
  },
  lineRemoveBtn: {
    background: "transparent",
    color: "#71717a",
    border: "none",
    padding: 4,
    display: "flex",
    alignItems: "center",
    cursor: "pointer",
  },
  cartFooter: {
    borderTop: "1px solid var(--hagon-border)",
    paddingTop: 12,
    display: "flex",
    flexDirection: "column",
    gap: 8,
  },
  subtotalRow: {
    display: "flex",
    justifyContent: "space-between",
    fontSize: 12,
    color: "#a1a1aa",
  },
  taxRow: {
    display: "flex",
    justifyContent: "space-between",
    fontSize: 11.5,
    color: "#71717a",
  },
  totalRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "baseline",
    fontSize: 13.5,
    fontWeight: 800,
    color: "#f4f4f5",
    paddingTop: 4,
  },
  grandTotalText: {
    fontSize: 22,
    color: "#ef4444",
    fontFamily: "'JetBrains Mono', monospace",
    fontWeight: 900,
  },
  chargeBtn: {
    marginTop: 6,
    padding: "13px",
    borderRadius: 8,
    background: "linear-gradient(135deg, #dc2626, #b91c1c)",
    color: "#ffffff",
    fontSize: 14.5,
    fontWeight: 900,
    letterSpacing: "0.04em",
    border: "1px solid #ef4444",
    boxShadow: "0 4px 16px rgba(220, 38, 38, 0.4)",
    cursor: "pointer",
  },
  chargeBtnDisabled: {
    opacity: 0.35,
    boxShadow: "none",
    cursor: "not-allowed",
  },
  loadingBox: {
    padding: 30,
    color: "#71717a",
    textAlign: "center",
    fontSize: 13,
  },
  emptyGrid: {
    padding: 40,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    color: "#71717a",
    gap: 10,
  },
};