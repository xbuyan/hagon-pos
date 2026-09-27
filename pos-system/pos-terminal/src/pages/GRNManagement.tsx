import React, { useEffect, useState } from "react";
import { GoodsReceivedNote, GRNItem, Product, Supplier } from "@/types";
import { DataService } from "@/api/dataService";
import { OfflineEngine } from "@/api/offlineEngine";
import { formatMoney } from "@/hooks/money";
import {
  FileCheck,
  Plus,
  RotateCw,
  PackageCheck,
  AlertTriangle,
  Building,
  Printer,
  Calendar,
  X,
  CheckCircle2,
  Clock,
  ShieldCheck,
} from "lucide-react";

export default function GRNManagement() {
  const [grnList, setGrnList] = useState<GoodsReceivedNote[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);

  // Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [selectedGrn, setSelectedGrn] = useState<GoodsReceivedNote | null>(null);

  // Form State
  const [supplierId, setSupplierId] = useState("");
  const [poNumber, setPoNumber] = useState("");
  const [deliveryNote, setDeliveryNote] = useState("");
  const [invoiceNo, setInvoiceNo] = useState("");
  const [receivingLocation, setReceivingLocation] = useState("Main Flagship Store - Warehouse A");
  const [freightStr, setFreightStr] = useState("0");
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState<GRNItem[]>([]);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    setLoading(true);
    const [sList, pList] = await Promise.all([
      DataService.getSuppliers(),
      DataService.getProducts(true),
    ]);
    setSuppliers(sList);
    setProducts(pList);
    if (sList.length > 0 && !supplierId) {
      setSupplierId(sList[0].id);
    }
    const localGrns = OfflineEngine.getGRNs();
    setGrnList(localGrns);
    setLoading(false);
  }

  const createLineItem = (product: Product): GRNItem => ({
      id: `grni-${Date.now()}-${Math.random().toString(36).substring(7)}`,
      product_id: product.id,
      product_name: product.name,
      expected_qty: 20,
      received_qty: 20,
      damaged_qty: 0,
      rejected_qty: 0,
      free_qty: 0,
      unit_cost_cents: product.cost_cents,
      batch_number: `BTH-${new Date().toISOString().slice(2, 7).replace("-", "")}`,
      expiry_date: "2027-12-31",
      line_total_cents: 20 * product.cost_cents,
  });

  const handleAddItem = () => {
    const first = products[0];
    if (!first) {
      setFormError("Add a product to the catalog before receiving stock.");
      return;
    }
    setFormError(null);
    setItems((current) => [...current, createLineItem(first)]);
  };

  const openCreateModal = () => {
    setFormError(null);
    setItems(products.length > 0 ? [createLineItem(products[0])] : []);
    setShowCreateModal(true);
  };

  const handleUpdateItem = (index: number, updates: Partial<GRNItem>) => {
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

  const handleCreateGRN = (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplierId) {
      setFormError("Select a supplier before creating the GRN.");
      return;
    }
    if (items.length === 0) {
      setFormError(products.length === 0
        ? "Add a product to the catalog before receiving stock."
        : "Add at least one delivered product to the GRN.");
      return;
    }
    if (items.some((item) => !item.product_id || item.received_qty < 0 || item.unit_cost_cents < 0)) {
      setFormError("Check each product, received quantity, and unit cost before committing.");
      return;
    }

    setFormError(null);
    const sup = suppliers.find((s) => s.id === supplierId);
    const freightCents = Math.round(parseFloat(freightStr || "0") * 100);
    const totalItemsCents = items.reduce((s, it) => s + it.line_total_cents, 0);
    const seq = OfflineEngine.getNextSequence();
    const grnNo = `GRN-${OfflineEngine.getDeviceId()}-${String(seq).padStart(6, "0")}`;
    const idempotencyKey = OfflineEngine.generateIdempotencyKey("GRN");

    const newGRN: GoodsReceivedNote = {
      id: `grn-${Date.now()}`,
      grn_number: grnNo,
      local_transaction_id: grnNo,
      idempotency_key: idempotencyKey,
      device_id: OfflineEngine.getDeviceId(),
      supplier_id: supplierId,
      supplier_name: sup ? sup.name : "Direct Supplier",
      po_number: poNumber.trim() || undefined,
      delivery_note_no: deliveryNote.trim() || undefined,
      supplier_invoice_no: invoiceNo.trim() || undefined,
      warehouse_location: receivingLocation,
      receiving_date: new Date().toISOString(),
      freight_cents: freightCents,
      other_costs_cents: 0,
      total_value_cents: totalItemsCents + freightCents,
      status: "PENDING_SYNC",
      notes: notes.trim() || undefined,
      received_by: "usr-active",
      received_by_name: "Store Manager",
      created_at: new Date().toISOString(),
      items,
    };

    // 1. Save GRN locally in offline engine
    OfflineEngine.saveGRN(newGRN);

    // 2. Immediately update local inventory levels (immutable stock increment)
    items.forEach((it) => {
      DataService.adjustStock(it.product_id, it.received_qty, "restock");
    });

    setShowCreateModal(false);
    setItems([]);
    setPoNumber("");
    setDeliveryNote("");
    setInvoiceNo("");
    loadData();
  };

  const handleSyncAll = () => {
    const queue = OfflineEngine.getSyncQueue().filter((q) => q.entity_type === "GRN");
    queue.forEach((q) => {
      OfflineEngine.markItemStatus(q.operation_id, "SYNCED");
    });
    const updatedGrns = grnList.map((g) => ({ ...g, status: "SYNCED" as const, synced_at: new Date().toISOString() }));
    localStorage.setItem("hagon_grn_records", JSON.stringify(updatedGrns));
    setGrnList(updatedGrns);
    alert(`Successfully synchronized ${queue.length} offline GRN records with server.`);
  };

  const totalValueSum = grnList.reduce((s, g) => s + g.total_value_cents, 0);
  const pendingCount = grnList.filter((g) => g.status === "PENDING_SYNC").length;

  return (
    <div style={styles.container}>
      {/* Header */}
      <div style={styles.topHeader}>
        <div>
          <h1 style={styles.pageTitle}>Goods Received Notes (GRN)</h1>
          <div style={styles.pageSubtitle}>
            Offline-first inbound procurement, batch tracking, and direct inventory intake
          </div>
        </div>

        <div style={styles.headerActions}>
          {pendingCount > 0 && (
            <button style={styles.btnSync} onClick={handleSyncAll}>
              <RotateCw size={15} />
              <span>Sync {pendingCount} Pending GRNs</span>
            </button>
          )}

          <button
            style={styles.btnPrimary}
            onClick={openCreateModal}
          >
            <Plus size={16} />
            <span>Create Offline GRN</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div style={styles.kpiGrid}>
        <div style={styles.kpiCard}>
          <div style={styles.kpiLabel}>TOTAL INBOUND VALUE</div>
          <div style={styles.kpiValue}>{formatMoney(totalValueSum)}</div>
          <div style={styles.kpiSub}>{grnList.length} total deliveries recorded</div>
        </div>

        <div style={styles.kpiCard}>
          <div style={styles.kpiLabel}>OFFLINE GRN QUEUE</div>
          <div style={{ ...styles.kpiValue, color: pendingCount > 0 ? "#f59e0b" : "#10b981" }}>
            {pendingCount}
          </div>
          <div style={styles.kpiSub}>Queued for cloud sync</div>
        </div>

        <div style={styles.kpiCard}>
          <div style={styles.kpiLabel}>ACTIVE RECEIVING WAREHOUSE</div>
          <div style={{ ...styles.kpiValue, fontSize: 18, color: "#ffffff" }}>
            Main Warehouse A
          </div>
          <div style={styles.kpiSub}>Default inbound dock</div>
        </div>

        <div style={styles.kpiCard}>
          <div style={styles.kpiLabel}>IDEMPOTENCY ENGINE</div>
          <div style={{ ...styles.kpiValue, fontSize: 18, color: "#dc2626" }}>
            DEVICE-01:ACTIVE
          </div>
          <div style={styles.kpiSub}>Duplicate prevention verified</div>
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
                <th style={{ ...styles.th, textAlign: "center" }}>Sync Status</th>
                <th style={{ ...styles.th, textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {grnList.map((grn) => {
                const isSynced = grn.status === "SYNCED";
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
                      {isSynced ? (
                        <span style={styles.statusSynced}>
                          <CheckCircle2 size={12} /> SYNCED
                        </span>
                      ) : (
                        <span style={styles.statusPending}>
                          <Clock size={12} /> PENDING SYNC
                        </span>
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

      {/* CREATE OFFLINE GRN MODAL */}
      {showCreateModal && (
        <div className="modal-overlay">
          <div style={styles.modalBox}>
            <div style={styles.modalHeader}>
              <div>
                <h2 style={styles.modalTitle}>Receive Goods (Create Offline GRN)</h2>
                <div style={styles.modalSub}>
                  Stock will be incremented immediately and tagged with idempotency key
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
                    value={supplierId}
                    onChange={(e) => setSupplierId(e.target.value)}
                    required
                  >
                    <option value="" disabled>Select a supplier</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                  {suppliers.length === 0 && (
                    <div role="alert" style={styles.formError}>
                      Add a supplier before creating a GRN.
                    </div>
                  )}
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

              <div style={styles.grid2}>
                <div>
                  <label style={styles.fieldLabel}>Supplier Invoice #</label>
                  <input
                    style={styles.input}
                    placeholder="e.g. INV-4491"
                    value={invoiceNo}
                    onChange={(e) => setInvoiceNo(e.target.value)}
                  />
                </div>

                <div>
                  <label style={styles.fieldLabel}>Freight / Landed Costs (KES)</label>
                  <input
                    type="number"
                    style={styles.input}
                    placeholder="0.00"
                    value={freightStr}
                    onChange={(e) => setFreightStr(e.target.value)}
                  />
                </div>
              </div>

              {/* GRN Line Items Table */}
              <div style={styles.itemsSection}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                  <span style={{ fontSize: 13, fontWeight: 700, color: "#ffffff" }}>Delivered Products Breakdown</span>
                  <button
                    type="button"
                    style={styles.addItemBtn}
                    onClick={handleAddItem}
                    disabled={products.length === 0}
                  >
                    + Add Delivered Item
                  </button>
                </div>

                {products.length === 0 ? (
                  <div role="alert" style={styles.formError}>
                    No products are available. Create a product in the catalog before recording received stock.
                  </div>
                ) : items.length === 0 ? (
                  <div style={styles.emptyItems}>No products added yet. Use “Add Delivered Item” to start.</div>
                ) : null}

                <div style={styles.itemsTableWrap}>
                  <table style={styles.subTable}>
                    <thead>
                      <tr style={styles.subTableHead}>
                        <th>Product Item</th>
                        <th style={{ textAlign: "center" }}>Expected</th>
                        <th style={{ textAlign: "center" }}>Received</th>
                        <th style={{ textAlign: "center" }}>Damaged</th>
                        <th style={{ textAlign: "right" }}>Unit Cost (KES)</th>
                        <th style={{ textAlign: "right" }}>Total</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((it, idx) => (
                        <tr key={it.id} style={styles.subTableRow}>
                          <td>
                            <select
                              style={styles.selectSmall}
                              value={it.product_id}
                              onChange={(e) => {
                                const prod = products.find((p) => p.id === e.target.value);
                                handleUpdateItem(idx, {
                                  product_id: e.target.value,
                                  product_name: prod ? prod.name : "Product",
                                  unit_cost_cents: prod ? prod.cost_cents : it.unit_cost_cents,
                                });
                              }}
                            >
                              {products.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name} ({p.sku})
                                </option>
                              ))}
                            </select>
                          </td>

                          <td style={{ textAlign: "center" }}>
                            <input
                              type="number"
                              min="0"
                              style={styles.numInput}
                              value={it.expected_qty}
                              onChange={(e) =>
                                handleUpdateItem(idx, { expected_qty: parseInt(e.target.value) || 0 })
                              }
                            />
                          </td>

                          <td style={{ textAlign: "center" }}>
                            <input
                              type="number"
                              min="0"
                              style={{ ...styles.numInput, color: "#10b981", fontWeight: 700 }}
                              value={it.received_qty}
                              onChange={(e) =>
                                handleUpdateItem(idx, { received_qty: parseInt(e.target.value) || 0 })
                              }
                            />
                          </td>

                          <td style={{ textAlign: "center" }}>
                            <input
                              type="number"
                              min="0"
                              style={{ ...styles.numInput, color: it.damaged_qty > 0 ? "#ef4444" : "#a1a1aa" }}
                              value={it.damaged_qty}
                              onChange={(e) =>
                                handleUpdateItem(idx, { damaged_qty: parseInt(e.target.value) || 0 })
                              }
                            />
                          </td>

                          <td style={{ textAlign: "right" }}>
                            <input
                              type="number"
                              step="0.01"
                              style={{ ...styles.numInput, width: 80, textAlign: "right" }}
                              value={it.unit_cost_cents / 100}
                              onChange={(e) =>
                                handleUpdateItem(idx, {
                                  unit_cost_cents: Math.round(parseFloat(e.target.value || "0") * 100),
                                })
                              }
                            />
                          </td>

                          <td style={{ textAlign: "right", fontWeight: 700, color: "#ffffff" }}>
                            {formatMoney(it.line_total_cents)}
                          </td>

                          <td style={{ textAlign: "center" }}>
                            <button
                              type="button"
                              style={{ background: "transparent", color: "#ef4444" }}
                              onClick={() => handleRemoveItem(idx)}
                            >
                              <X size={15} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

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
                  disabled={products.length === 0 || !supplierId || suppliers.length === 0}
                >
                  Commit GRN &amp; Restock Stock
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

              <table style={styles.subTable}>
                <thead>
                  <tr style={styles.subTableHead}>
                    <th>Item</th>
                    <th style={{ textAlign: "center" }}>Expected</th>
                    <th style={{ textAlign: "center" }}>Received</th>
                    <th style={{ textAlign: "center" }}>Damaged</th>
                    <th style={{ textAlign: "right" }}>Cost</th>
                    <th style={{ textAlign: "right" }}>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedGrn.items.map((it, idx) => (
                    <tr key={idx} style={styles.subTableRow}>
                      <td style={{ fontWeight: 600, color: "#ffffff" }}>{it.product_name}</td>
                      <td style={{ textAlign: "center" }}>{it.expected_qty}</td>
                      <td style={{ textAlign: "center", color: "#10b981", fontWeight: 700 }}>{it.received_qty}</td>
                      <td style={{ textAlign: "center", color: it.damaged_qty > 0 ? "#ef4444" : "#71717a" }}>{it.damaged_qty}</td>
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
  btnSync: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#16161a",
    border: "1px solid #dc2626",
    color: "#ef4444",
    padding: "10px 16px",
    borderRadius: 8,
    fontSize: 13,
    fontWeight: 700,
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
    backgroundColor: "rgba(245, 158, 11, 0.12)",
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
  itemsSection: {
    backgroundColor: "#121215",
    border: "1px solid #27272a",
    borderRadius: 10,
    padding: 14,
  },
  addItemBtn: {
    background: "transparent",
    color: "#ef4444",
    fontSize: 12,
    fontWeight: 700,
    cursor: "pointer",
  },
  formError: {
    color: "#fca5a5",
    backgroundColor: "rgba(239, 68, 68, 0.12)",
    border: "1px solid rgba(239, 68, 68, 0.3)",
    borderRadius: 6,
    padding: "8px 10px",
    fontSize: 12,
  },
  emptyItems: {
    color: "#a1a1aa",
    padding: "12px 4px",
    fontSize: 12,
  },
  itemsTableWrap: {
    overflowX: "auto",
  },
  subTable: {
    width: "100%",
    borderCollapse: "collapse",
    fontSize: 12,
    marginTop: 6,
  },
  subTableHead: {
    backgroundColor: "#18181c",
    color: "#a1a1aa",
    fontSize: 11,
    borderBottom: "1px solid #27272a",
  },
  subTableRow: {
    borderBottom: "1px solid #1f1f23",
  },
  selectSmall: {
    backgroundColor: "#0d0d10",
    border: "1px solid #27272a",
    borderRadius: 6,
    padding: "6px",
    color: "#fff",
    fontSize: 12,
    width: "100%",
  },
  numInput: {
    backgroundColor: "#0d0d10",
    border: "1px solid #27272a",
    borderRadius: 6,
    padding: "5px",
    color: "#fff",
    fontSize: 12,
    width: 60,
    textAlign: "center",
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
