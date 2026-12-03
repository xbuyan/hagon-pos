import type React from "react";
import { X } from "lucide-react";
import { Product } from "@/types";
import { formatMoney } from "@/hooks/money";
import type { GRNLineForm } from "@/features/grn/types";
import { grnTableStyles } from "@/features/grn/grnTableStyles";

interface Props {
  items: GRNLineForm[];
  products: Product[];
  onAddItem: () => void;
  onUpdateItem: (index: number, updates: Partial<GRNLineForm>) => void;
  onRemoveItem: (index: number) => void;
}

export default function GRNItemsEditor({ items, products, onAddItem, onUpdateItem, onRemoveItem }: Props) {
  return (
    <section style={styles.section}>
      <div style={styles.header}>
        <div>
          <div style={styles.title}>Delivered Products Breakdown</div>
          <div style={styles.description}>Expected quantity is a reference; actual received may be higher. Damaged and rejected units together cannot exceed received.</div>
        </div>
        <button type="button" style={styles.addButton} onClick={onAddItem}>+ Add Delivered Item</button>
      </div>

      {items.length === 0 && <div style={styles.empty}>No products added yet. Use “Add Delivered Item” to start.</div>}

      <div style={styles.tableWrap}>
        <table style={grnTableStyles.subTable}>
          <thead><tr style={grnTableStyles.subTableHead}>
            <th>Product Item</th>
            <th style={styles.center}>Expected qty</th>
            <th style={styles.center}>Received qty</th>
            <th style={styles.center}>Damaged qty</th>
            <th style={styles.center}>Rejected qty</th>
            <th style={styles.center}>Free qty</th>
            <th style={styles.right}>Unit Cost (KES)</th>
            <th style={styles.right}>Total</th>
            <th />
          </tr></thead>
          <tbody>{items.map((item, index) => <tr key={item.id} style={grnTableStyles.subTableRow}>
            <td>
              <select
                style={styles.smallInput}
                value={item.product_mode === "manual" ? "__manual__" : item.product_id}
                onChange={(event) => {
                  if (event.target.value === "__manual__") {
                    onUpdateItem(index, { product_id: "", product_name: "", unit: "pcs", product_mode: "manual", manual_sku: "", manual_unit: "pcs", manual_price_cents: 0, manual_reorder_level: 0 });
                    return;
                  }
                  const product = products.find((candidate) => candidate.id === event.target.value);
                  onUpdateItem(index, {
                    product_id: event.target.value,
                    product_name: product?.name ?? "Product",
                    unit: product?.unit ?? "pcs",
                    unit_cost_cents: product?.cost_cents ?? item.unit_cost_cents,
                    product_mode: "catalog",
                    manual_sku: product?.sku ?? "",
                    manual_unit: product?.unit ?? "each",
                    manual_price_cents: product?.price_cents ?? 0,
                    manual_reorder_level: product?.reorder_level ?? 0,
                  });
                }}
              >
                <option value="__manual__">Enter product manually...</option>
                {products.map((product) => <option key={product.id} value={product.id}>{product.name} ({product.sku})</option>)}
              </select>
              {item.product_mode === "catalog" && <div style={styles.description}>Unit: {products.find((product) => product.id === item.product_id)?.unit || "pcs"}</div>}
              {item.product_mode === "manual" && <div style={styles.manualFields}>
                <input style={styles.smallInput} placeholder="Product name *" value={item.product_name} onChange={(event) => onUpdateItem(index, { product_name: event.target.value })} required />
                <input style={styles.smallInput} placeholder="Unique SKU *" value={item.manual_sku} onChange={(event) => onUpdateItem(index, { manual_sku: event.target.value })} required />
                <select style={styles.smallInput} aria-label="Manual product unit" value={item.manual_unit} onChange={(event) => onUpdateItem(index, { manual_unit: event.target.value, unit: event.target.value })} required><option value="pcs">pcs</option><option value="kg">kg</option></select>
                <input type="number" min="0" step="0.01" style={styles.smallInput} placeholder="Selling price (KES)" value={item.manual_price_cents / 100} onChange={(event) => onUpdateItem(index, { manual_price_cents: Math.round(Number(event.target.value || 0) * 100) })} />
                <input type="number" min="0" style={styles.smallInput} placeholder="Reorder level" value={item.manual_reorder_level} onChange={(event) => onUpdateItem(index, { manual_reorder_level: Number(event.target.value) || 0 })} />
              </div>}
            </td>
            <td style={styles.center}><input aria-label={`Expected quantity (${item.product_mode === "manual" ? item.manual_unit : products.find((product) => product.id === item.product_id)?.unit || "pcs"})`} type="number" min="0" step="1" style={styles.numberInput} value={item.expected_qty} onChange={(event) => onUpdateItem(index, { expected_qty: Number.parseInt(event.target.value, 10) || 0 })} /></td>
            <td style={styles.center}><input aria-label={`Received quantity (${item.product_mode === "manual" ? item.manual_unit : products.find((product) => product.id === item.product_id)?.unit || "pcs"})`} type="number" min={item.damaged_qty + item.rejected_qty} step="1" style={{ ...styles.numberInput, color: "#10b981", fontWeight: 700 }} value={item.received_qty} onChange={(event) => onUpdateItem(index, { received_qty: Math.max(item.damaged_qty + item.rejected_qty, Number.parseInt(event.target.value, 10) || 0) })} /></td>
            <td style={styles.center}><input aria-label="Damaged quantity" type="number" min="0" max={Math.max(0, item.received_qty - item.rejected_qty)} style={{ ...styles.numberInput, color: item.damaged_qty > 0 ? "#ef4444" : "var(--hagon-text-muted)" }} value={item.damaged_qty} onChange={(event) => onUpdateItem(index, { damaged_qty: Math.min(Math.max(0, item.received_qty - item.rejected_qty), Number.parseInt(event.target.value, 10) || 0) })} /></td>
            <td style={styles.center}><input aria-label="Rejected quantity" type="number" min="0" max={Math.max(0, item.received_qty - item.damaged_qty)} style={styles.numberInput} value={item.rejected_qty} onChange={(event) => onUpdateItem(index, { rejected_qty: Math.min(Math.max(0, item.received_qty - item.damaged_qty), Number.parseInt(event.target.value, 10) || 0) })} /></td>
            <td style={styles.center}><input aria-label="Free quantity" type="number" min="0" style={styles.numberInput} value={item.free_qty} onChange={(event) => onUpdateItem(index, { free_qty: Number.parseInt(event.target.value, 10) || 0 })} /></td>
            <td style={styles.right}><input aria-label="Unit cost" type="number" min="0" step="0.01" style={{ ...styles.numberInput, width: 80, textAlign: "right" }} value={item.unit_cost_cents / 100} onChange={(event) => onUpdateItem(index, { unit_cost_cents: Math.round(Number(event.target.value || 0) * 100) })} /></td>
            <td style={styles.rightStrong}>{formatMoney(item.line_total_cents)}</td>
            <td style={styles.center}><button type="button" style={styles.removeButton} aria-label="Remove item" onClick={() => onRemoveItem(index)}><X size={14} /></button></td>
          </tr>)}</tbody>
        </table>
      </div>
    </section>
  );
}

const styles: Record<string, React.CSSProperties> = {
  section: { backgroundColor: "var(--hagon-surface-1)", border: "1px solid var(--hagon-border)", borderRadius: 10, padding: 14 },
  header: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 8 },
  title: { fontSize: 13, fontWeight: 700, color: "var(--hagon-text-pure)" },
  description: { color: "var(--hagon-text-muted)", fontSize: 11, marginTop: 3 },
  addButton: { background: "transparent", color: "#ef4444", fontSize: 12, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" },
  empty: { color: "var(--hagon-text-muted)", padding: "12px 4px", fontSize: 12 },
  tableWrap: { overflowX: "auto" },
  smallInput: { width: "100%", minWidth: 90, backgroundColor: "var(--hagon-surface-1)", border: "1px solid var(--hagon-border)", borderRadius: 6, padding: "7px 8px", color: "var(--hagon-text-pure)", fontSize: 11 },
  manualFields: { display: "grid", gap: 5, marginTop: 6 },
  numberInput: { width: 68, backgroundColor: "var(--hagon-surface-1)", border: "1px solid var(--hagon-border)", borderRadius: 6, padding: "7px 6px", color: "var(--hagon-text-pure)", fontSize: 11, textAlign: "center" },
  center: { textAlign: "center" },
  right: { textAlign: "right" },
  rightStrong: { textAlign: "right", fontWeight: 700, color: "var(--hagon-text-pure)" },
  removeButton: { background: "transparent", color: "#ef4444", cursor: "pointer", fontSize: 16 },
};
