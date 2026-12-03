import React, { useState } from "react";
import { Category, Product, Supplier } from "@/types";
import { X, Plus, Package } from "lucide-react";

interface Props {
  product?: Product | null;
  categories: Category[];
  suppliers: Supplier[];
  onClose: () => void;
  onSave: (p: Omit<Product, "id">, id?: string) => Promise<void>;
  onOpenCategoryModal: () => void;
}

export default function ProductModal({
  product,
  categories,
  suppliers,
  onClose,
  onSave,
  onOpenCategoryModal,
}: Props) {
  const [sku, setSku] = useState(product?.sku || "");
  const [barcode, setBarcode] = useState(product?.barcode || "");
  const [name, setName] = useState(product?.name || "");
  const [categoryId, setCategoryId] = useState(product?.category_id || "");
  const [supplierId, setSupplierId] = useState(product?.supplier_id || "");
  const [unit, setUnit] = useState(product?.unit || "pcs");
  const [costStr, setCostStr] = useState(
    product ? String(product.cost_cents / 100) : ""
  );
  const [priceStr, setPriceStr] = useState(
    product ? String(product.price_cents / 100) : ""
  );
  const [stockStr, setStockStr] = useState(
    product ? String(product.stock_qty) : "0"
  );
  const [reorderStr, setReorderStr] = useState(
    product ? String(product.reorder_level) : "10"
  );
  const [active, setActive] = useState(product ? product.active : true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const costCents = Math.round(parseFloat(costStr || "0") * 100);
  const priceCents = Math.round(parseFloat(priceStr || "0") * 100);

  // Compute margin preview
  const marginPercent =
    priceCents > 0
      ? Math.round(((priceCents - costCents) / priceCents) * 100)
      : 0;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError("Product name is required.");
      return;
    }
    if (!sku.trim()) {
      setError("SKU is required.");
      return;
    }
    if (priceCents < 0) {
      setError("Price cannot be negative.");
      return;
    }

    setSubmitting(true);
    try {
      const cat = categories.find((c) => c.id === categoryId);
      const payload: Omit<Product, "id"> = {
        sku: sku.trim().toUpperCase(),
        barcode: barcode.trim() || null,
        name: name.trim(),
        category_id: categoryId || null,
        category_name: cat ? cat.name : "Uncategorized",
        supplier_id: supplierId || null,
        price_cents: priceCents,
        cost_cents: costCents,
        stock_qty: parseInt(stockStr || "0", 10),
        reorder_level: parseInt(reorderStr || "0", 10),
        unit: unit.trim() || "pcs",
        active,
      };

      await onSave(payload, product ? product.id : undefined);
      onClose();
    } catch (err: any) {
      setError(err?.response?.data?.error || "Failed to save product.");
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-overlay">
      <div style={styles.modalBox}>
        <div style={styles.header}>
          <div style={styles.headerLeft}>
            <Package size={18} color="var(--hagon-red)" />
            <div>
              <h2 style={styles.title}>
                {product ? "Edit Product" : "Add New Product"}
              </h2>
              <div style={styles.subtitle}>
                Manage product details, pricing, and stock thresholds
              </div>
            </div>
          </div>
          <button style={styles.closeBtn} onClick={onClose} disabled={submitting}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={styles.body}>
          <div style={styles.grid2}>
            <div style={styles.field}>
              <label style={styles.label}>Product SKU *</label>
              <input
                style={styles.input}
                placeholder="e.g. BEV-001"
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                required
              />
            </div>
            <div style={styles.field}>
              <label style={styles.label}>Barcode / EAN</label>
              <input
                style={styles.input}
                placeholder="e.g. 600123456001"
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
              />
            </div>
          </div>

          <div style={styles.field}>
            <label style={styles.label}>Product Name *</label>
            <input
              style={styles.input}
              placeholder="e.g. Premium Arabica Coffee 250g"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <div style={styles.grid2}>
            <div style={styles.field}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <label style={styles.label}>Category</label>
                <button
                  type="button"
                  style={styles.inlineActionBtn}
                  onClick={onOpenCategoryModal}
                >
                  <Plus size={11} /> New Cat
                </button>
              </div>
              <select
                style={styles.select}
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
              >
                <option value="">None / Uncategorized</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div style={styles.field}>
              <label style={styles.label}>Unit of Measure</label>
              <input
                style={styles.input}
                placeholder="pcs, bottle, kg, loaf..."
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
              />
            </div>
          </div>

          <div style={styles.field}>
            <label style={styles.label}>Supplier for automatic orders below 50 kg</label>
            <select style={styles.select} value={supplierId} onChange={(event) => setSupplierId(event.target.value)}>
              <option value="">No supplier assigned</option>
              {suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
            </select>
          </div>

          <div style={styles.pricingCard}>
            <div style={styles.grid3}>
              <div style={styles.field}>
                <label style={styles.label}>Cost Price (KES)</label>
                <input
                  type="number"
                  step="0.01"
                  style={styles.input}
                  placeholder="0.00"
                  value={costStr}
                  onChange={(e) => setCostStr(e.target.value)}
                />
              </div>

              <div style={styles.field}>
                <label style={styles.label}>Selling Price (KES) *</label>
                <input
                  type="number"
                  step="0.01"
                  style={styles.inputHighlight}
                  placeholder="0.00"
                  value={priceStr}
                  onChange={(e) => setPriceStr(e.target.value)}
                  required
                />
              </div>

              <div style={styles.field}>
                <label style={styles.label}>Gross Margin %</label>
                <div
                  style={{
                    ...styles.marginBadge,
                    color: marginPercent > 20 ? "#34d399" : marginPercent > 0 ? "#fbbf24" : "#f87171",
                  }}
                >
                  {marginPercent}%
                </div>
              </div>
            </div>
          </div>

          <div style={styles.grid2}>
            <div style={styles.field}>
              <label style={styles.label}>Current Stock Quantity</label>
              <input
                type="number"
                style={styles.input}
                value={stockStr}
                onChange={(e) => setStockStr(e.target.value)}
              />
            </div>
            <div style={styles.field}>
              <label style={styles.label}>Reorder Alert Level</label>
              <input
                type="number"
                style={styles.input}
                value={reorderStr}
                onChange={(e) => setReorderStr(e.target.value)}
              />
            </div>
          </div>

          <div style={styles.checkboxRow}>
            <input
              type="checkbox"
              id="activeProductCheck"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
              style={styles.checkbox}
            />
            <label htmlFor="activeProductCheck" style={{ fontSize: 13, color: "var(--hagon-text-main)" }}>
              Active in POS catalog (visible for till checkout)
            </label>
          </div>

          {error && <div style={styles.errorBox}>{error}</div>}

          <div style={styles.footer}>
            <button type="button" style={styles.cancelBtn} onClick={onClose} disabled={submitting}>
              Cancel
            </button>
            <button type="submit" style={styles.saveBtn} disabled={submitting}>
              {submitting ? "Saving..." : product ? "Update Product" : "Create Product"}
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
    maxWidth: 560,
    boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.7)",
    maxHeight: "calc(100vh - 40px)",
    display: "flex",
    flexDirection: "column",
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
    minHeight: 0,
    overflowY: "auto",
  },
  grid2: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: 12,
  },
  grid3: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr 1fr",
    gap: 12,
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
  input: {
    backgroundColor: "var(--hagon-bg)",
    border: "1px solid #28374f",
    borderRadius: 8,
    padding: "9px 12px",
    color: "var(--hagon-text-pure)",
    fontSize: 13,
    outline: "none",
  },
  inputHighlight: {
    backgroundColor: "var(--hagon-bg)",
    border: "1px solid var(--hagon-primary)",
    borderRadius: 8,
    padding: "9px 12px",
    color: "var(--hagon-primary)",
    fontSize: 14,
    fontWeight: 700,
    outline: "none",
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
  inlineActionBtn: {
    background: "transparent",
    color: "var(--hagon-primary)",
    fontSize: 11,
    fontWeight: 600,
    display: "flex",
    alignItems: "center",
    gap: 2,
    padding: 0,
  },
  pricingCard: {
    background: "var(--hagon-bg)",
    padding: 12,
    borderRadius: 10,
    border: "1px solid #1e293b",
  },
  marginBadge: {
    height: 38,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#0e1420",
    borderRadius: 8,
    border: "1px solid #233148",
    fontSize: 14,
    fontWeight: 700,
  },
  checkboxRow: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    paddingTop: 4,
  },
  checkbox: {
    width: 16,
    height: 16,
    accentColor: "var(--hagon-primary)",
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
  saveBtn: {
    backgroundColor: "var(--hagon-primary)",
    color: "#fff",
    fontWeight: 600,
    padding: "10px 20px",
    borderRadius: 8,
    fontSize: 13,
  },
};
