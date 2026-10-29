import React, { useEffect, useRef, useState } from "react";
import { isAxiosError } from "axios";
import {
  CreateGRNItem,
  GoodsReceivedNote,
  LocalPurchaseOrder,
  Product,
  Supplier,
} from "@/types";
import { DataService } from "@/api/dataService";
import { OfflineEngine } from "@/api/offlineEngine";
import { formatMoney } from "@/hooks/money";
import GRNItemsEditor from "@/features/grn/components/GRNItemsEditor";
import { grnTableStyles } from "@/features/grn/grnTableStyles";
import type { GRNLineForm } from "@/features/grn/types";
import {
  FileCheck,
  Plus,
  PackageCheck,
  AlertTriangle,
  Printer,
  X,
  CheckCircle2,
} from "lucide-react";

function getGRNErrorMessage(error: unknown, fallback: string): string {
  if (isAxiosError<{ error?: string }>(error)) {
    return error.response?.data?.error || error.message;
  }
  return error instanceof Error ? error.message : fallback;
}

export default function GRNManagement() {
  const [grnList, setGrnList] = useState<GoodsReceivedNote[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [lpos, setLpos] = useState<LocalPurchaseOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [selectedGrn, setSelectedGrn] = useState<GoodsReceivedNote | null>(null);

  // Form State
  const [supplierMode, setSupplierMode] = useState<"catalog" | "manual">("catalog");
  const [supplierId, setSupplierId] = useState("");
  const [manualSupplier, setManualSupplier] = useState({
    name: "",
    contact: "",
    payment_terms: "",
    lead_time_days: 0,
  });
  const [poNumber, setPoNumber] = useState("");
  const [selectedLpoId, setSelectedLpoId] = useState("");
  const [deliveryNote, setDeliveryNote] = useState("");
  const [invoiceNo, setInvoiceNo] = useState("");
  const [receivingLocation, setReceivingLocation] = useState("");
  const [freightStr, setFreightStr] = useState("0");
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState<GRNLineForm[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const preselectedLpoHandled = useRef(false);

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (loading || preselectedLpoHandled.current) return;
    const lpoID = new URLSearchParams(window.location.search).get("po_id");
    if (!lpoID) {
      preselectedLpoHandled.current = true;
      return;
    }
    const lpo = lpos.find((candidate) => candidate.id === lpoID);
    if (!lpo) return;
    preselectedLpoHandled.current = true;
    openCreateModal();
    selectPurchaseOrder(lpo.id);
  }, [loading, lpos, products]);

  async function loadData() {
    setLoading(true);
    setLoadError(null);
    try {
      const [options, serverGRNs, purchaseOrders] = await Promise.all([
        DataService.getGRNFormOptions(),
        DataService.getGRNs(),
        DataService.getLPOs(),
      ]);
      setSuppliers(options.suppliers);
      setProducts(options.products);
      setLpos(purchaseOrders);
      setSupplierId((current) => current || options.suppliers[0]?.id || "");
      setGrnList(serverGRNs);
    } catch (error) {
      setLoadError(getGRNErrorMessage(error, "Could not load GRN data from the server."));
    } finally {
      setLoading(false);
    }
  }

  const createLineItem = (product?: Product): GRNLineForm => ({
      id: `grni-${Date.now()}-${Math.random().toString(36).substring(7)}`,
      product_id: product?.id || "",
      product_name: product?.name || "",
      unit: product?.unit || "pcs",
      expected_qty: 0,
      received_qty: 0,
      damaged_qty: 0,
      rejected_qty: 0,
      free_qty: 0,
      unit_cost_cents: product?.cost_cents || 0,
      batch_number: "",
      expiry_date: "",
      line_total_cents: 0,
      product_mode: product ? "catalog" : "manual",
      manual_sku: "",
      manual_unit: product?.unit || "pcs",
      manual_price_cents: product?.price_cents || 0,
      manual_reorder_level: product?.reorder_level || 0,
  });

  const handleAddItem = () => {
    setFormError(null);
    setItems((current) => [...current, createLineItem(products[0])]);
  };

  const openCreateModal = () => {
    setFormError(null);
    setSupplierMode("catalog");
    setManualSupplier({ name: "", contact: "", payment_terms: "", lead_time_days: 0 });
    setSupplierId(suppliers[0]?.id || "");
    setSelectedLpoId("");
    setPoNumber("");
    setDeliveryNote("");
    setInvoiceNo("");
    setFreightStr("0");
    setNotes("");
    setReceivingLocation("");
    setItems([createLineItem(products[0])]);
    setShowCreateModal(true);
  };

  const selectPurchaseOrder = (lpoID: string) => {
    setSelectedLpoId(lpoID);
    const lpo = lpos.find((candidate) => candidate.id === lpoID);
    if (!lpo) {
      setPoNumber("");
      setItems([createLineItem(products[0])]);
      return;
    }
    setSupplierMode("catalog");
    setSupplierId(lpo.supplier_id);
    setPoNumber(lpo.lpo_number);
    setItems(lpo.items
      .filter((item) => item.quantity_ordered > item.quantity_received)
      .map((item) => {
        const product = products.find((candidate) => candidate.id === item.product_id);
        return {
          ...createLineItem(product),
          product_id: product?.id || "",
          product_name: product?.name || item.product_name,
          unit: item.unit || product?.unit || "pcs",
          expected_qty: item.quantity_ordered - item.quantity_received,
          unit_cost_cents: item.unit_cost,
          product_mode: product ? "catalog" as const : "manual" as const,
          manual_sku: product?.sku || "",
          manual_unit: item.unit || product?.unit || "pcs",
        };
      }));
  };

  const handleUpdateItem = (index: number, updates: Partial<GRNLineForm>) => {
    setItems((current) => current.map((item, itemIndex) => {
      if (itemIndex !== index) return item;
      const updated = { ...item, ...updates };
      updated.line_total_cents = updated.received_qty * updated.unit_cost_cents;
      return updated;
    }));
  };

  const handleRemoveItem = (index: number) => {
    setItems((current) => current.filter((_, itemIndex) => itemIndex !== index));
  };

  const handleCreateGRN = async (e: React.FormEvent) => {
    e.preventDefault();
    if (supplierMode === "catalog" && !supplierId) {
      setFormError("Select a supplier or choose manual supplier entry.");
      return;
    }
    if (supplierMode === "manual" && !manualSupplier.name.trim()) {
      setFormError("Enter the supplier name.");
      return;
    }
    if (!receivingLocation.trim()) {
      setFormError("Enter the receiving warehouse or location.");
      return;
    }
    if (items.length === 0) {
      setFormError("Add at least one delivered product to the GRN.");
      return;
    }
    if (items.some((item) =>
      (item.product_mode === "catalog" && !item.product_id) ||
      (item.product_mode === "manual" && (!item.product_name.trim() || !item.manual_sku.trim() || !item.manual_unit.trim())) ||
      item.expected_qty < 0 || item.received_qty < 0 || item.damaged_qty < 0 ||
      item.rejected_qty < 0 || item.free_qty < 0 || item.unit_cost_cents < 0 ||
      item.damaged_qty > item.received_qty - item.rejected_qty ||
      (item.received_qty === 0 && item.free_qty === 0)
    )) {
      const invalid = items.find((item) => item.damaged_qty > item.received_qty - item.rejected_qty);
      setFormError(invalid
        ? `${invalid.product_name || "A product"}: damaged (${invalid.damaged_qty}) plus rejected (${invalid.rejected_qty}) units cannot exceed received (${invalid.received_qty}).`
        : "Check every product and quantity. Quantities and unit cost must be non-negative, and each line needs received or free units.");
      return;
    }
    const freight = Number(freightStr);
    if (!Number.isFinite(freight) || freight < 0) {
      setFormError("Freight must be a valid non-negative amount.");
      return;
    }

    setFormError(null);
    setSubmitting(true);
    try {
      await DataService.createGRN({
        idempotency_key: OfflineEngine.generateIdempotencyKey("GRN"),
        device_id: OfflineEngine.getDeviceId(),
        lpo_id: selectedLpoId || undefined,
        ...(supplierMode === "catalog"
          ? { supplier_id: supplierId }
          : { supplier: manualSupplier }),
        po_number: poNumber.trim() || undefined,
        delivery_note_no: deliveryNote.trim() || undefined,
        supplier_invoice_no: invoiceNo.trim() || undefined,
        warehouse_location: receivingLocation.trim(),
        freight_cents: Math.round(freight * 100),
        notes: notes.trim() || undefined,
        items: items.map((item): CreateGRNItem => ({
          ...(item.product_mode === "catalog"
            ? { product_id: item.product_id }
            : {
                product: {
                  name: item.product_name.trim(),
                  sku: item.manual_sku.trim(),
                  unit: item.manual_unit.trim(),
                  price_cents: item.manual_price_cents,
                  reorder_level: item.manual_reorder_level,
                },
              }),
          expected_qty: item.expected_qty,
          received_qty: item.received_qty,
          damaged_qty: item.damaged_qty,
          rejected_qty: item.rejected_qty,
          free_qty: item.free_qty,
          unit_cost_cents: item.unit_cost_cents,
          batch_number: item.batch_number?.trim() || undefined,
          expiry_date: item.expiry_date?.trim() || undefined,
        })),
      });
      setShowCreateModal(false);
      setItems([]);
      setPoNumber("");
      setDeliveryNote("");
      setInvoiceNo("");
      setFreightStr("0");
      setNotes("");
      await loadData();
    } catch (error) {
      setFormError(getGRNErrorMessage(error, "The GRN could not be saved to the server."));
    } finally {
      setSubmitting(false);
    }
  };

  const totalValueSum = grnList.reduce((s, g) => s + g.total_value_cents, 0);
  const pendingInspectionGrns = grnList.filter((grn) => grn.status === "PENDING_INSPECTION");
  const releasedGrnCount = grnList.length - pendingInspectionGrns.length;

  return (
    <div style={styles.container}>
      {/* Header */}
      <div style={styles.topHeader}>
        <div>
          <h1 style={styles.pageTitle}>Goods Received Notes (GRN)</h1>
          <div style={styles.pageSubtitle}>
            Record deliveries; accepted units stay held until quality inspection passes
          </div>
        </div>

        <div style={styles.headerActions}>
          <button
            style={styles.btnPrimary}
            onClick={openCreateModal}
          >
            <Plus size={16} />
            <span>Create GRN</span>
          </button>
        </div>
      </div>

      {loadError && <div role="alert" style={styles.formError}>{loadError}</div>}

      {pendingInspectionGrns.length > 0 && (
        <div style={styles.pendingInspectionBanner}>
          <div>
            <strong>Procurement hold:</strong> {pendingInspectionGrns.length} delivery note(s) have accepted quantities awaiting quality inspection.
          </div>
          <div style={styles.pendingInspectionMeta}>Pending quantities are excluded from stock and sales until quality sign-off.</div>
        </div>
      )}

      {/* KPI Cards */}
      <div style={styles.kpiGrid}>
        <div style={styles.kpiCard}>
          <div style={styles.kpiLabel}>TOTAL INBOUND VALUE</div>
          <div style={styles.kpiValue}>{formatMoney(totalValueSum)}</div>
          <div style={styles.kpiSub}>{grnList.length} total deliveries recorded</div>
        </div>

        <div style={styles.kpiCard}>
          <div style={styles.kpiLabel}>RELEASED NOTES</div>
          <div style={{ ...styles.kpiValue, color: "#10b981" }}>{releasedGrnCount}</div>
          <div style={styles.kpiSub}>Passed inspection and added to stock</div>
        </div>

        <div style={styles.kpiCard}>
          <div style={styles.kpiLabel}>RECEIVING LOCATION</div>
          <div style={{ ...styles.kpiValue, fontSize: 18, color: "#ffffff" }}>
            {receivingLocation || "Choose on each GRN"}
          </div>
          <div style={styles.kpiSub}>Entered for each receipt</div>
        </div>

        <div style={styles.kpiCard}>
          <div style={styles.kpiLabel}>IDEMPOTENCY ENGINE</div>
          <div style={{ ...styles.kpiValue, fontSize: 18, color: "#10b981" }}>
            API ENFORCED
          </div>
          <div style={styles.kpiSub}>Store-scoped retry protection</div>
        </div>
      </div>

      {/* GRN List Table */}
      <div style={styles.tableCard}>
        {loading ? (
          <div style={styles.loadingWrap}>Loading GRN records...</div>
        ) : grnList.length === 0 ? (
          <div style={styles.emptyWrap}>
            <PackageCheck size={44} color="#3f3f46" />
            <p style={{ marginTop: 12, color: "#a1a1aa" }}>No Goods Received Notes created yet.</p>
            <button
              style={{ ...styles.btnPrimary, marginTop: 14 }}
              onClick={openCreateModal}
            >
              Create First GRN
            </button>
          </div>
        ) : (
          <table style={styles.table}>
            <thead>
              <tr style={styles.tableHeadRow}>
                <th style={styles.th}>GRN Number</th>
                <th style={styles.th}>Supplier</th>
                <th style={styles.th}>PO / Invoice #</th>
                <th style={styles.th}>Receiving Date</th>
                <th style={{ ...styles.th, textAlign: "right" }}>Total Value</th>
                <th style={{ ...styles.th, textAlign: "center" }}>Record Status</th>
                <th style={{ ...styles.th, textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {grnList.map((grn) => {
                return (
                  <tr key={grn.id} style={styles.tableRow}>
                    <td style={styles.td}>
                      <div style={styles.grnNumText}>{grn.grn_number}</div>
                      <div style={styles.idempotencyText}>{grn.idempotency_key}</div>
                    </td>

                    <td style={styles.td}>
                      <span style={{ fontWeight: 700, color: "#ffffff" }}>{grn.supplier_name}</span>
                    </td>

                    <td style={styles.td}>
                      <div style={{ color: "#d4d4d8" }}>PO: {grn.po_number || "Direct Delivery"}</div>
                      {grn.supplier_invoice_no && (
                        <div style={{ fontSize: 11, color: "#71717a" }}>Inv: {grn.supplier_invoice_no}</div>
                      )}
                    </td>

                    <td style={styles.td}>
                      {new Date(grn.receiving_date).toLocaleDateString()}
                    </td>

                    <td style={{ ...styles.td, textAlign: "right", fontWeight: 700, color: "#ffffff" }}>
                      {formatMoney(grn.total_value_cents)}
                    </td>

                    <td style={{ ...styles.td, textAlign: "center" }}>
                      {grn.status === "PENDING_INSPECTION" ? (
                        <span style={styles.statusPending}><AlertTriangle size={12} /> PENDING INSPECTION</span>
                      ) : (
                        <span style={styles.statusSynced}><CheckCircle2 size={12} /> RELEASED</span>
                      )}
                    </td>

                    <td style={{ ...styles.td, textAlign: "right" }}>
                      <button
                        style={styles.viewBtn}
                        onClick={() => setSelectedGrn(grn)}
                      >
                        <FileCheck size={13} /> View GRN
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* CREATE GRN MODAL */}
      {showCreateModal && (
        <div className="modal-overlay">
          <div style={styles.modalBox}>
            <div style={styles.modalHeader}>
              <div>
                <h2 style={styles.modalTitle}>Receive Goods</h2>
                <div style={styles.modalSub}>
                  The GRN and accepted quantities are saved to the server together.
                </div>
              </div>
              <button type="button" style={styles.closeBtn} onClick={() => setShowCreateModal(false)}>
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateGRN} style={styles.modalBody}>
              <div style={styles.grid3}>
                <div>
                  <label style={styles.fieldLabel}>Supplier *</label>
                  <select
                    style={styles.select}
                    value={supplierMode === "manual" ? "__manual__" : supplierId}
                    onChange={(e) => {
                      if (e.target.value === "__manual__") {
                        setSupplierMode("manual");
                        setSupplierId("");
                      } else {
                        setSupplierMode("catalog");
                        setSupplierId(e.target.value);
                      }
                    }}
                    required
                  >
                    <option value="" disabled>Select a supplier</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                    <option value="__manual__">Enter supplier manually…</option>
                  </select>
                </div>

                <div>
                  <label style={styles.fieldLabel}>Link Purchase Order</label>
                  <select
                    style={styles.select}
                    value={selectedLpoId}
                    onChange={(e) => selectPurchaseOrder(e.target.value)}
                  >
                    <option value="">Direct / external delivery</option>
                    {lpos.filter((lpo) => lpo.status === "sent" || lpo.status === "partially_received").map((lpo) => (
                      <option key={lpo.id} value={lpo.id}>{lpo.lpo_number} - {lpo.supplier_name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={styles.fieldLabel}>Purchase Order # (Optional)</label>
                  <input
                    style={styles.input}
                    placeholder="e.g. PO-2026-081"
                    value={poNumber}
                    onChange={(e) => setPoNumber(e.target.value)}
                  />
                </div>

                <div>
                  <label style={styles.fieldLabel}>Delivery Note #</label>
                  <input
                    style={styles.input}
                    placeholder="e.g. DN-99120"
                    value={deliveryNote}
                    onChange={(e) => setDeliveryNote(e.target.value)}
                  />
                </div>
              </div>

              {supplierMode === "manual" && (
                <div style={styles.grid2}>
                  <div>
                    <label style={styles.fieldLabel}>New Supplier Name *</label>
                    <input
                      style={styles.input}
                      value={manualSupplier.name}
                      onChange={(e) => setManualSupplier((current) => ({ ...current, name: e.target.value }))}
                      required
                    />
                  </div>
                  <div>
                    <label style={styles.fieldLabel}>Contact</label>
                    <input
                      style={styles.input}
                      value={manualSupplier.contact}
                      onChange={(e) => setManualSupplier((current) => ({ ...current, contact: e.target.value }))}
                    />
                  </div>
                  <div>
                    <label style={styles.fieldLabel}>Payment Terms</label>
                    <input
                      style={styles.input}
                      value={manualSupplier.payment_terms}
                      onChange={(e) => setManualSupplier((current) => ({ ...current, payment_terms: e.target.value }))}
                    />
                  </div>
                  <div>
                    <label style={styles.fieldLabel}>Lead Time (days)</label>
                    <input
                      type="number"
                      min="0"
                      style={styles.input}
                      value={manualSupplier.lead_time_days}
                      onChange={(e) => setManualSupplier((current) => ({ ...current, lead_time_days: parseInt(e.target.value, 10) || 0 }))}
                    />
                  </div>
                </div>
              )}

              <div style={styles.grid2}>
                <div>
                  <label style={styles.fieldLabel}>Receiving Warehouse / Location *</label>
                  <input
                    style={styles.input}
                    placeholder="e.g. Main Store - Warehouse A"
                    value={receivingLocation}
                    onChange={(e) => setReceivingLocation(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label style={styles.fieldLabel}>Supplier Invoice #</label>
                  <input
                    style={styles.input}
                    placeholder="e.g. INV-4491"
                    value={invoiceNo}
                    onChange={(e) => setInvoiceNo(e.target.value)}
                  />
                </div>
              </div>

              <div style={styles.grid2}>
                <div>
                  <label style={styles.fieldLabel}>Freight / Landed Costs (KES)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    style={styles.input}
                    placeholder="0.00"
                    value={freightStr}
                    onChange={(e) => setFreightStr(e.target.value)}
                  />
                </div>
              </div>

              <GRNItemsEditor items={items} products={products} onAddItem={handleAddItem} onUpdateItem={handleUpdateItem} onRemoveItem={handleRemoveItem} />

              {formError && <div role="alert" style={styles.formError}>{formError}</div>}

              <div>
                <label style={styles.fieldLabel}>Receiving Inspector Notes</label>
                <input
                  style={styles.input}
                  placeholder="e.g. Delivery arrived in good sealed condition"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>

              <div style={styles.modalFooter}>
                <button
                  type="button"
                  style={styles.btnSecondary}
                  onClick={() => setShowCreateModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={styles.btnPrimary}
                  disabled={submitting}
                >
                  {submitting ? "Saving GRN…" : "Save GRN & Hold for Inspection"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* VIEW GRN DETAIL MODAL */}
      {selectedGrn && (
        <div className="modal-overlay">
          <div style={{ ...styles.modalBox, maxWidth: 640 }}>
            <div style={styles.modalHeader}>
              <div>
                <h2 style={styles.modalTitle}>Goods Received Note #{selectedGrn.grn_number}</h2>
                <div style={styles.modalSub}>{selectedGrn.idempotency_key}</div>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button style={styles.printMiniBtn} onClick={() => window.print()}>
                  <Printer size={14} /> Print GRN
                </button>
                <button style={styles.closeBtn} onClick={() => setSelectedGrn(null)}>
                  <X size={18} />
                </button>
              </div>
            </div>

            <div style={styles.modalBody}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, backgroundColor: "#141417", padding: 12, borderRadius: 8 }}>
                <div>
                  <div style={{ fontSize: 11, color: "#71717a" }}>SUPPLIER</div>
                  <div style={{ fontWeight: 700, color: "#ffffff" }}>{selectedGrn.supplier_name}</div>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: "#71717a" }}>RECEIVING DOCK</div>
                  <div style={{ color: "#d4d4d8" }}>{selectedGrn.warehouse_location}</div>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: "#71717a" }}>DATE &amp; TIME</div>
                  <div style={{ color: "#d4d4d8" }}>{new Date(selectedGrn.receiving_date).toLocaleString()}</div>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: "#71717a" }}>INSPECTOR</div>
                  <div style={{ color: "#d4d4d8" }}>{selectedGrn.received_by_name}</div>
                </div>
              </div>

              <table style={grnTableStyles.subTable}>
                <thead>
                  <tr style={grnTableStyles.subTableHead}>
                    <th>Item</th>
                    <th style={{ textAlign: "center" }}>Expected</th>
                    <th style={{ textAlign: "center" }}>Received</th>
                    <th style={{ textAlign: "center" }}>Damaged</th>
                    <th style={{ textAlign: "center" }}>Rejected</th>
                    <th style={{ textAlign: "center" }}>Free</th>
                    <th style={{ textAlign: "right" }}>Cost</th>
                    <th style={{ textAlign: "right" }}>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedGrn.items.map((it, idx) => (
                    <tr key={idx} style={grnTableStyles.subTableRow}>
                      <td style={{ fontWeight: 600, color: "#ffffff" }}>{it.product_name}</td>
                      <td style={{ textAlign: "center" }}>{it.expected_qty}</td>
                      <td style={{ textAlign: "center", color: "#10b981", fontWeight: 700 }}>{it.received_qty}</td>
                      <td style={{ textAlign: "center", color: it.damaged_qty > 0 ? "#ef4444" : "#71717a" }}>{it.damaged_qty}</td>
                      <td style={{ textAlign: "center", color: it.rejected_qty > 0 ? "#ef4444" : "#71717a" }}>{it.rejected_qty}</td>
                      <td style={{ textAlign: "center" }}>{it.free_qty}</td>
                      <td style={{ textAlign: "right" }}>{formatMoney(it.unit_cost_cents)}</td>
                      <td style={{ textAlign: "right", fontWeight: 700, color: "#ffffff" }}>{formatMoney(it.line_total_cents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 10 }}>
                <div style={{ fontSize: 16, fontWeight: 800, color: "#dc2626", fontFamily: "'JetBrains Mono', monospace" }}>
                  TOTAL VALUATION: {formatMoney(selectedGrn.total_value_cents)}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    padding: "24px 32px",
    display: "flex",
    flexDirection: "column",
    gap: 20,
  },
  topHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  },
  pageTitle: {
    fontSize: 22,
    fontWeight: 900,
    color: "#ffffff",
  },
  pageSubtitle: {
    fontSize: 13,
    color: "#a1a1aa",
    marginTop: 2,
  },
  headerActions: {
    display: "flex",
    gap: 10,
  },
  btnPrimary: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#dc2626",
    color: "#fff",
    padding: "10px 18px",
    borderRadius: 8,
    fontSize: 13,
    fontWeight: 700,
    boxShadow: "0 4px 14px rgba(220, 38, 38, 0.4)",
  },
  btnSecondary: {
    backgroundColor: "#1f1f23",
    color: "#d4d4d8",
    padding: "9px 16px",
    borderRadius: 8,
    fontSize: 13,
    fontWeight: 600,
  },
  kpiGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(4, 1fr)",
    gap: 16,
  },
  kpiCard: {
    backgroundColor: "#121215",
    border: "1px solid #27272a",
    borderRadius: 12,
    padding: "18px 20px",
    display: "flex",
    flexDirection: "column",
    gap: 4,
  },
  kpiLabel: {
    fontSize: 11,
    fontWeight: 800,
    color: "#71717a",
    letterSpacing: "0.06em",
  },
  kpiValue: {
    fontSize: 22,
    fontWeight: 900,
    color: "#ffffff",
    fontFamily: "'JetBrains Mono', monospace",
  },
  kpiSub: {
    fontSize: 11.5,
    color: "#a1a1aa",
  },
  tableCard: {
    backgroundColor: "#121215",
    border: "1px solid #27272a",
    borderRadius: 12,
    overflow: "hidden",
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    fontSize: 13,
  },
  tableHeadRow: {
    backgroundColor: "#18181c",
    borderBottom: "1px solid #27272a",
  },
  th: {
    textAlign: "left",
    padding: "12px 16px",
    color: "#a1a1aa",
    fontSize: 11.5,
    fontWeight: 700,
    textTransform: "uppercase",
    letterSpacing: "0.04em",
  },
  tableRow: {
    borderBottom: "1px solid #1f1f24",
  },
  td: {
    padding: "12px 16px",
    color: "#d4d4d8",
  },
  grnNumText: {
    fontFamily: "'JetBrains Mono', monospace",
    fontWeight: 700,
    color: "#ffffff",
  },
  idempotencyText: {
    fontFamily: "'JetBrains Mono', monospace",
    fontSize: 10,
    color: "#71717a",
  },
  statusSynced: {
    display: "inline-flex",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(16, 185, 129, 0.12)",
    color: "#34d399",
    padding: "3px 8px",
    borderRadius: 4,
    fontSize: 10.5,
    fontWeight: 800,
  },
  statusPending: {
    display: "inline-flex",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(245, 158, 11, 0.14)",
    color: "#fbbf24",
    padding: "3px 8px",
    borderRadius: 4,
    fontSize: 10.5,
    fontWeight: 800,
  },
  viewBtn: {
    display: "inline-flex",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#1f1f23",
    color: "#f4f4f5",
    padding: "6px 10px",
    borderRadius: 6,
    fontSize: 12,
    fontWeight: 600,
  },
  modalBox: {
    backgroundColor: "#0d0d10",
    border: "1px solid #27272a",
    borderRadius: 16,
    width: "100%",
    maxWidth: 720,
    boxShadow: "0 25px 50px rgba(0, 0, 0, 0.9)",
    overflow: "hidden",
  },
  modalHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "16px 20px",
    backgroundColor: "#141417",
    borderBottom: "1px solid #27272a",
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: 800,
    color: "#ffffff",
  },
  modalSub: {
    fontSize: 11.5,
    color: "#a1a1aa",
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 6,
    backgroundColor: "#1f1f23",
    color: "#a1a1aa",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  modalBody: {
    padding: 20,
    display: "flex",
    flexDirection: "column",
    gap: 14,
    maxHeight: "80vh",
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
  fieldLabel: {
    display: "block",
    fontSize: 11.5,
    fontWeight: 700,
    color: "#a1a1aa",
    marginBottom: 4,
  },
  input: {
    backgroundColor: "#141417",
    border: "1px solid #27272a",
    borderRadius: 8,
    padding: "9px 12px",
    color: "#ffffff",
    fontSize: 13,
    outline: "none",
    width: "100%",
    boxSizing: "border-box",
  },
  select: {
    backgroundColor: "#141417",
    border: "1px solid #27272a",
    borderRadius: 8,
    padding: "9px 12px",
    color: "#ffffff",
    fontSize: 13,
    outline: "none",
    width: "100%",
  },
  formError: {
    color: "#fca5a5",
    backgroundColor: "rgba(239, 68, 68, 0.12)",
    border: "1px solid rgba(239, 68, 68, 0.3)",
    borderRadius: 6,
    padding: "8px 10px",
    fontSize: 12,
  },
  pendingInspectionBanner: {
    display: "flex",
    flexDirection: "column",
    gap: 4,
    padding: "12px 14px",
    borderRadius: 8,
    backgroundColor: "rgba(245, 158, 11, 0.12)",
    border: "1px solid rgba(245, 158, 11, 0.35)",
    color: "#fbbf24",
    fontSize: 12.5,
  },
  pendingInspectionMeta: {
    color: "#fcd34d",
    fontSize: 11.5,
  },
  modalFooter: {
    display: "flex",
    justifyContent: "flex-end",
    gap: 10,
    paddingTop: 10,
    borderTop: "1px solid #27272a",
  },
  printMiniBtn: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#1f1f23",
    color: "#fff",
    padding: "6px 12px",
    borderRadius: 6,
    fontSize: 12,
    fontWeight: 600,
  },
  loadingWrap: {
    padding: 40,
    textAlign: "center",
    color: "#a1a1aa",
  },
  emptyWrap: {
    padding: 50,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
  },
};
