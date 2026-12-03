import React, { useState } from "react";
import { DataService, type CreateLPOInput } from "@/api/dataService";
import { Product, PurchaseRequisition, Supplier } from "@/types";
import { X } from "lucide-react";

type LPOItemDraft = { product_id: string; product_name: string; unit: string; quantity: number; cost: number };

interface Props {
  suppliers: Supplier[];
  products: Product[];
  requisitions: PurchaseRequisition[];
  onClose: () => void;
  onCreated: () => void;
}

export default function CreateLPOModal({ suppliers, products, requisitions, onClose, onCreated }: Props) {
  const [selectedSupplierId, setSelectedSupplierId] = useState(suppliers[0]?.id ?? "");
  const [selectedRequisitionId, setSelectedRequisitionId] = useState("");
  const [supplierMode, setSupplierMode] = useState<"existing" | "manual">("existing");
  const [manualSupplier, setManualSupplier] = useState({ name: "", contact: "", payment_terms: "Net 30", lead_time_days: 3 });
  const [expectedDate, setExpectedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [items, setItems] = useState<LPOItemDraft[]>(() => [makeItem(products[0])]);
  const [saving, setSaving] = useState(false);
  const [loadingRequisition, setLoadingRequisition] = useState(false);
  const [error, setError] = useState("");

  function updateItem(index: number, update: Partial<LPOItemDraft>) {
    setItems((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, ...update } : item));
  }

  async function selectRequisition(id: string) {
    setSelectedRequisitionId(id);
    setError("");
    if (!id) {
      setItems([makeItem(products[0])]);
      return;
    }

    setItems([]);
    setLoadingRequisition(true);
    try {
      const requisition = await DataService.getRequisition(id);
      setItems(requisition.items.map((item) => {
        const product = products.find((candidate) => candidate.id === item.product_id);
        return {
          product_id: item.product_id,
          product_name: item.product_name,
          unit: product?.unit || "pcs",
          quantity: item.quantity_requested,
          cost: item.estimated_unit_cost,
        };
      }));
    } catch (loadError) {
      setError((loadError as { response?: { data?: { error?: string } } }).response?.data?.error ?? "Could not load the approved requisition.");
    } finally {
      setLoadingRequisition(false);
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (supplierMode === "existing" && !selectedSupplierId) {
      setError("Select a supplier or choose manual supplier entry.");
      return;
    }
    if (supplierMode === "manual" && !manualSupplier.name.trim()) {
      setError("Enter the supplier name.");
      return;
    }
    if (items.length === 0 || items.some((item) => item.quantity <= 0 || item.cost < 0 || (!item.product_id && !item.product_name.trim()))) {
      setError("Add valid purchase items with a description, positive quantity and non-negative cost.");
      return;
    }

    const payload: CreateLPOInput = {
      ...(selectedRequisitionId ? { pr_id: selectedRequisitionId } : {}),
      ...(supplierMode === "existing" ? { supplier_id: selectedSupplierId } : {
        supplier: { ...manualSupplier, name: manualSupplier.name.trim(), contact: manualSupplier.contact.trim() },
      }),
      expected_date: expectedDate,
      items: items.map((item) => {
        const product = products.find((candidate) => candidate.id === item.product_id);
        return {
          ...(item.product_id ? { product_id: item.product_id } : {}),
          product_name: item.product_id ? product?.name ?? item.product_name : item.product_name.trim(),
          unit: product?.unit ?? item.unit,
          quantity_ordered: item.quantity,
          unit_cost: item.cost,
        };
      }),
    };

    setSaving(true);
    try {
      await DataService.createLPO(payload);
      onCreated();
    } catch (createError) {
      setError((createError as { response?: { data?: { error?: string } } }).response?.data?.error ?? (createError instanceof Error ? createError.message : "Could not create this purchase order."));
    } finally {
      setSaving(false);
    }
  }

  return <div className="modal-overlay">
    <div style={styles.modalBox}>
      <div style={styles.header}>
        <div style={styles.title}>Create Local Purchase Order (LPO)</div>
        <button type="button" style={styles.closeButton} onClick={onClose} aria-label="Close LPO form"><X size={18} /></button>
      </div>
      <form onSubmit={(event) => void submit(event)} style={styles.form}>
        {error && <div role="alert" style={styles.error}>{error}</div>}
        <label style={styles.field}>Approved requisition
          <select style={styles.input} value={selectedRequisitionId} onChange={(event) => void selectRequisition(event.target.value)} disabled={loadingRequisition}>
            <option value="">Create LPO without a requisition</option>
            {requisitions.filter((requisition) => requisition.status === "approved").map((requisition) => (
              <option key={requisition.id} value={requisition.id}>{requisition.id} - {requisition.store_name}</option>
            ))}
          </select>
        </label>
        <label style={styles.field}>Supplier
          <select style={styles.input} value={supplierMode === "manual" ? "__manual__" : selectedSupplierId} onChange={(event) => {
            if (event.target.value === "__manual__") setSupplierMode("manual");
            else { setSupplierMode("existing"); setSelectedSupplierId(event.target.value); }
          }} required={supplierMode === "existing"}>
            <option value="" disabled>Select a supplier</option>
            {suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name} ({supplier.payment_terms})</option>)}
            <option value="__manual__">Enter supplier manually...</option>
          </select>
        </label>
        {supplierMode === "manual" && <div style={styles.fieldGrid}>
          <label style={styles.field}>Supplier name *<input style={styles.input} value={manualSupplier.name} onChange={(event) => setManualSupplier((current) => ({ ...current, name: event.target.value }))} required /></label>
          <label style={styles.field}>Contact<input style={styles.input} value={manualSupplier.contact} onChange={(event) => setManualSupplier((current) => ({ ...current, contact: event.target.value }))} /></label>
          <label style={styles.field}>Payment terms<input style={styles.input} value={manualSupplier.payment_terms} onChange={(event) => setManualSupplier((current) => ({ ...current, payment_terms: event.target.value }))} /></label>
          <label style={styles.field}>Lead time (days)<input type="number" min="0" style={styles.input} value={manualSupplier.lead_time_days} onChange={(event) => setManualSupplier((current) => ({ ...current, lead_time_days: Math.max(0, Number.parseInt(event.target.value, 10) || 0) }))} /></label>
        </div>}
        <label style={styles.field}>Expected delivery date<input type="date" style={styles.input} value={expectedDate} onChange={(event) => setExpectedDate(event.target.value)} required /></label>

        <div style={styles.itemHeader}><strong>Purchase items</strong>{!selectedRequisitionId && <button type="button" style={styles.addButton} onClick={() => setItems((current) => [...current, makeItem(products[0])])}>+ Add item</button>}</div>
        <div style={styles.itemsList}>
          {items.map((item, index) => {
            const selectedProduct = products.find((product) => product.id === item.product_id);
            return <div key={index} style={styles.itemRow}>
              <div style={styles.productFields}>
                <select style={styles.input} value={item.product_id} disabled={Boolean(selectedRequisitionId)} onChange={(event) => {
                  const product = products.find((candidate) => candidate.id === event.target.value);
                  updateItem(index, { product_id: event.target.value, product_name: product?.name ?? "", unit: product?.unit ?? item.unit, cost: product?.cost_cents ?? item.cost });
                }}>
                  <option value="">Manual item (not in catalog)</option>
                  {products.map((product) => <option key={product.id} value={product.id}>{product.name} ({product.unit || "pcs"})</option>)}
                </select>
                {!item.product_id && <input style={styles.input} placeholder="Manual item description" value={item.product_name} onChange={(event) => updateItem(index, { product_name: event.target.value })} required />}
                {!item.product_id && <select aria-label="Manual item unit" style={styles.input} value={item.unit} onChange={(event) => updateItem(index, { unit: event.target.value })}><option value="pcs">pcs</option><option value="kg">kg</option></select>}
              </div>
              <label style={styles.quantityField}>{item.unit || "pcs"}<input aria-label={`Quantity (${item.unit || "pcs"})`} type="number" min="1" step="1" style={styles.input} value={item.quantity} disabled={Boolean(selectedRequisitionId)} onChange={(event) => updateItem(index, { quantity: Math.max(1, Number.parseInt(event.target.value, 10) || 1) })} /></label>
              <input aria-label="Unit cost" type="number" min="0" step="0.01" style={styles.input} value={item.cost / 100} disabled={Boolean(selectedRequisitionId)} onChange={(event) => updateItem(index, { cost: Math.max(0, Math.round(Number(event.target.value || 0) * 100)) })} />
              <div style={styles.lineTotal}>{selectedProduct?.name ? `${selectedProduct.name}` : item.product_name}</div>
              {!selectedRequisitionId && <button type="button" style={styles.removeButton} onClick={() => setItems((current) => current.filter((_, itemIndex) => itemIndex !== index))} aria-label="Remove item">×</button>}
            </div>;
          })}
        </div>
        <div style={styles.footer}>
          <button type="button" style={styles.cancelButton} onClick={onClose}>Cancel</button>
          <button type="submit" style={styles.submitButton} disabled={saving || loadingRequisition || items.length === 0}>{saving ? "Saving..." : "Generate LPO"}</button>
        </div>
      </form>
    </div>
  </div>;
}

function makeItem(product?: Product): LPOItemDraft {
  return { product_id: product?.id ?? "", product_name: "", unit: product?.unit || "pcs", quantity: 10, cost: product?.cost_cents ?? 0 };
}

const styles: Record<string, React.CSSProperties> = {
  modalBox: {
    width: "min(100%, 680px)",
    maxHeight: "92vh",
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
    background: "var(--hagon-surface-1)",
    color: "var(--hagon-text-main)",
    border: "1px solid var(--hagon-border-strong)",
    borderRadius: 9,
  },
  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    padding: 17,
    borderBottom: "1px solid var(--hagon-border)",
  },
  title: {
    fontSize: 15,
    fontWeight: 800,
    color: "var(--hagon-text-pure)",
  },
  closeButton: {
    display: "grid",
    placeItems: "center",
    width: 32,
    height: 32,
    border: "1px solid var(--hagon-border-strong)",
    borderRadius: 5,
    background: "var(--hagon-surface-2)",
    color: "var(--hagon-text-main)",
    cursor: "pointer",
  },
  form: {
    display: "flex",
    flexDirection: "column",
    gap: 13,
    padding: 17,
    overflowY: "auto",
  },
  field: {
    display: "grid",
    gap: 6,
    color: "var(--hagon-text-muted)",
    fontSize: 11,
    fontWeight: 750,
  },
  fieldGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
    gap: 10,
  },
  input: {
    width: "100%",
    minWidth: 0,
    boxSizing: "border-box",
    padding: "9px 10px",
    border: "1px solid var(--hagon-border-strong)",
    borderRadius: 5,
    background: "var(--hagon-bg)",
    color: "var(--hagon-text-main)",
    fontSize: 12,
  },
  itemHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
    color: "var(--hagon-text-pure)",
    fontSize: 12.5,
  },
  addButton: {
    padding: "7px 10px",
    border: "1px solid var(--hagon-border-strong)",
    borderRadius: 5,
    background: "var(--hagon-surface-2)",
    color: "var(--hagon-primary)",
    fontSize: 11,
    fontWeight: 750,
    cursor: "pointer",
  },
  itemsList: {
    display: "grid",
    gap: 8,
    maxHeight: 260,
    overflowY: "auto",
  },
  itemRow: {
    display: "grid",
    gridTemplateColumns: "minmax(0, 2fr) 75px 90px minmax(70px, 1fr) 28px",
    alignItems: "start",
    gap: 7,
  },
  productFields: {
    display: "grid",
    gap: 5,
  },
  quantityField: {
    display: "grid",
    gap: 4,
    color: "var(--hagon-text-muted)",
    fontSize: 10,
    fontWeight: 700,
  },
  lineTotal: {
    paddingTop: 9,
    color: "var(--hagon-text-muted)",
    fontSize: 10,
    overflowWrap: "anywhere",
  },
  removeButton: {
    height: 32,
    border: "1px solid var(--hagon-border-strong)",
    borderRadius: 5,
    background: "transparent",
    color: "#f87171",
    fontSize: 17,
    cursor: "pointer",
  },
  footer: {
    display: "flex",
    justifyContent: "flex-end",
    gap: 8,
    paddingTop: 13,
    borderTop: "1px solid var(--hagon-border)",
  },
  cancelButton: {
    minHeight: 38,
    padding: "0 13px",
    border: "1px solid var(--hagon-border-strong)",
    borderRadius: 6,
    background: "var(--hagon-surface-2)",
    color: "var(--hagon-text-main)",
    fontSize: 12,
    fontWeight: 700,
    cursor: "pointer",
  },
  submitButton: {
    minHeight: 38,
    padding: "0 14px",
    border: "1px solid var(--hagon-primary)",
    borderRadius: 6,
    background: "var(--hagon-primary)",
    color: "#ffffff",
    fontSize: 12,
    fontWeight: 800,
    cursor: "pointer",
  },
  error: {
    padding: 10,
    border: "1px solid rgba(239,68,68,.4)",
    borderRadius: 5,
    background: "rgba(127,29,29,.25)",
    color: "#fecaca",
    fontSize: 12,
  },
};
