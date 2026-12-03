import React, { useState } from "react";
import { Product } from "@/types";
import { X, Layers, PlusCircle, MinusCircle } from "lucide-react";

interface Props {
  products: Product[];
  initialProductId?: string;
  onClose: () => void;
  onAdjust: (productId: string, qtyDelta: number, reason: "restock" | "adjustment") => Promise<void>;
}

export default function StockAdjustmentModal({
  products,
  initialProductId,
  onClose,
  onAdjust,
}: Props) {
  const [productId, setProductId] = useState(initialProductId || products[0]?.id || "");
  const [type, setType] = useState<"restock" | "adjustment">("restock");
  const [qty, setQty] = useState("10");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedProduct = products.find((p) => p.id === productId);
  const changeQty = parseInt(qty || "0", 10);
  const resultingQty =
    selectedProduct
      ? type === "restock"
        ? selectedProduct.stock_qty + changeQty
        : Math.max(0, selectedProduct.stock_qty - changeQty)
      : 0;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!productId) {
      setError("Please select a product.");
      return;
    }
    if (changeQty <= 0) {
      setError("Quantity must be greater than 0.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const delta = type === "restock" ? changeQty : -changeQty;
      await onAdjust(productId, delta, type);
      onClose();
    } catch (err: any) {
      setError(err?.response?.data?.error || "Failed to adjust stock.");
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-overlay">
      <div style={styles.modalBox}>
        <div style={styles.header}>
          <div style={styles.headerLeft}>
            <Layers size={18} color="var(--hagon-primary)" />
            <div>
              <h2 style={styles.title}>Quick Stock Adjustment</h2>
              <div style={styles.subtitle}>Restock inventory or record stock shrinkage/adjustments</div>
            </div>
          </div>
          <button style={styles.closeBtn} onClick={onClose} disabled={submitting}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={styles.body}>
          <div style={styles.typeSelector}>
            <button
              type="button"
              style={{
                ...styles.typeBtn,
                ...(type === "restock" ? styles.typeBtnRestockActive : {}),
              }}
              onClick={() => setType("restock")}
            >
              <PlusCircle size={16} />
              <span>Restock / Delivery (+)</span>
            </button>
            <button
              type="button"
              style={{
                ...styles.typeBtn,
                ...(type === "adjustment" ? styles.typeBtnAdjustActive : {}),
              }}
              onClick={() => setType("adjustment")}
            >
              <MinusCircle size={16} />
              <span>Adjustment / Damage (-)</span>
            </button>
          </div>

          <div style={styles.field}>
            <label style={styles.label}>Select Product</label>
            <select
              style={styles.select}
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.sku}) — Current: {p.stock_qty} {p.unit || "pcs"}
                </option>
              ))}
            </select>
          </div>

          <div style={styles.field}>
            <label style={styles.label}>Quantity to {type === "restock" ? "Add" : "Deduct"}</label>
            <input
              type="number"
              min="1"
              style={styles.input}
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              required
            />
          </div>

          {selectedProduct && (
            <div style={styles.previewBox}>
              <div style={styles.previewRow}>
                <span>Current Stock:</span>
                <strong>{selectedProduct.stock_qty}</strong>
              </div>
              <div style={styles.previewRow}>
                <span>Adjustment:</span>
                <span style={{ color: type === "restock" ? "#34d399" : "#f87171" }}>
                  {type === "restock" ? `+${changeQty}` : `-${changeQty}`}
                </span>
              </div>
              <div style={{ ...styles.previewRow, borderTop: "1px solid #233148", paddingTop: 8, marginTop: 4 }}>
                <span>New Stock Level:</span>
                <strong style={{ fontSize: 16, color: "var(--hagon-primary)" }}>{resultingQty} {selectedProduct.unit || "pcs"}</strong>
              </div>
            </div>
          )}

          {error && <div style={styles.errorBox}>{error}</div>}

          <div style={styles.footer}>
            <button type="button" style={styles.cancelBtn} onClick={onClose} disabled={submitting}>
              Cancel
            </button>
            <button type="submit" style={styles.submitBtn} disabled={submitting}>
              {submitting ? "Updating..." : "Save Stock Adjustment"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  modalBox: {
    backgroundColor: "var(--hagon-surface-1)",
    border: "1px solid #1f2937",
    borderRadius: 16,
    width: "100%",
    maxWidth: 480,
    boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.7)",
    overflow: "hidden",
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "16px 20px",
    borderBottom: "1px solid #1f2937",
    backgroundColor: "var(--hagon-surface-2)",
  },
  headerLeft: {
    display: "flex",
    alignItems: "center",
    gap: 10,
  },
  title: {
    fontSize: 16,
    fontWeight: 700,
    color: "var(--hagon-text-pure)",
  },
  subtitle: {
    fontSize: 12,
    color: "var(--hagon-text-muted)",
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    background: "var(--hagon-border)",
    color: "var(--hagon-text-muted)",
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
  typeSelector: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: 8,
  },
  typeBtn: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    padding: "10px",
    borderRadius: 8,
    background: "var(--hagon-surface-2)",
    border: "1px solid #233148",
    color: "var(--hagon-text-muted)",
    fontSize: 12,
    fontWeight: 600,
  },
  typeBtnRestockActive: {
    background: "rgba(16, 185, 129, 0.15)",
    borderColor: "#10b981",
    color: "#34d399",
  },
  typeBtnAdjustActive: {
    background: "rgba(239, 68, 68, 0.15)",
    borderColor: "#ef4444",
    color: "#f87171",
  },
  field: {
    display: "flex",
    flexDirection: "column",
    gap: 4,
  },
  label: {
    fontSize: 12,
    fontWeight: 600,
    color: "var(--hagon-text-main)",
  },
  select: {
    backgroundColor: "var(--hagon-bg)",
    border: "1px solid #28374f",
    borderRadius: 8,
    padding: "9px 12px",
    color: "var(--hagon-text-pure)",
    fontSize: 13,
    outline: "none",
  },
  input: {
    backgroundColor: "var(--hagon-bg)",
    border: "1px solid #28374f",
    borderRadius: 8,
    padding: "9px 12px",
    color: "var(--hagon-text-pure)",
    fontSize: 15,
    fontWeight: 600,
    outline: "none",
  },
  previewBox: {
    backgroundColor: "var(--hagon-bg)",
    border: "1px solid #1e293b",
    borderRadius: 10,
    padding: 12,
    display: "flex",
    flexDirection: "column",
    gap: 6,
    fontSize: 13,
  },
  previewRow: {
    display: "flex",
    justifyContent: "space-between",
    color: "var(--hagon-text-main)",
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
    marginTop: 8,
  },
  cancelBtn: {
    backgroundColor: "var(--hagon-surface-3)",
    color: "var(--hagon-text-main)",
    padding: "10px 18px",
    borderRadius: 8,
    fontSize: 13,
  },
  submitBtn: {
    backgroundColor: "var(--hagon-primary)",
    color: "#fff",
    fontWeight: 600,
    padding: "10px 20px",
    borderRadius: 8,
    fontSize: 13,
  },
};
