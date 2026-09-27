import React, { useEffect, useState } from "react";
import { LocalPurchaseOrder, Product, PurchaseRequisition, Supplier } from "@/types";
import { DataService } from "@/api/dataService";
import { formatMoney } from "@/hooks/money";
import {
  Truck,
  Plus,
  PackageCheck,
  Building,
  FileCheck,
  CheckCircle2,
  X,
  Send,
} from "lucide-react";

export default function Procurement() {
  const [lpos, setLpos] = useState<LocalPurchaseOrder[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [requisitions, setRequisitions] = useState<PurchaseRequisition[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [lpoError, setLpoError] = useState("");

  const [activeTab, setActiveTab] = useState<"lpo" | "suppliers" | "requisitions">("lpo");

  // Modals
  const [showSupplierModal, setShowSupplierModal] = useState(false);
  const [showLpoModal, setShowLpoModal] = useState(false);

  // Supplier form
  const [supName, setSupName] = useState("");
  const [supContact, setSupContact] = useState("");
  const [supTerms, setSupTerms] = useState("Net 30");
  const [supLeadTime, setSupLeadTime] = useState("3");

  // LPO form
  const [selectedSupplierId, setSelectedSupplierId] = useState("");
  const [expectedDate, setExpectedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [lpoItems, setLpoItems] = useState<{
    product_id: string;
    product_name: string;
    quantity: number;
    cost: number;
  }[]>([]);

  useEffect(() => {
    loadAll();
  }, []);

  async function loadAll() {
    setLoading(true);
    const [lList, sList, rList, pList] = await Promise.all([
      DataService.getLPOs(),
      DataService.getSuppliers(),
      DataService.getRequisitions(),
      DataService.getProducts(true),
    ]);
    setLpos(lList);
    setSuppliers(sList);
    setRequisitions(rList);
    setProducts(pList);
    if (sList.length > 0 && !selectedSupplierId) {
      setSelectedSupplierId(sList[0].id);
    }
    setLoading(false);
  }

  const handleCreateSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supName.trim()) return;
    await DataService.createSupplier({
      name: supName.trim(),
      contact: supContact.trim(),
      payment_terms: supTerms,
      lead_time_days: parseInt(supLeadTime || "1", 10),
    });
    setSupName("");
    setSupContact("");
    setShowSupplierModal(false);
    loadAll();
  };

  const handleReceiveGoods = async (lpo: LocalPurchaseOrder) => {
    if (!confirm(`Confirm receipt of all remaining items for ${lpo.lpo_number}? Catalog products will be added to inventory.`)) {
      return;
    }
    setLpoError("");
    const items = lpo.items
      .map((item) => ({
        lpo_item_id: item.id ?? "",
        product_id: item.product_id,
        received_quantity: item.quantity_ordered - item.quantity_received,
      }))
      .filter((item) => item.received_quantity > 0);
    try {
      await DataService.receiveLPOGoods(lpo.id, items);
      await loadAll();
    } catch (error) {
      setLpoError(error instanceof Error ? error.message : "Could not receive this purchase order.");
    }
  };

  const handleSendLpo = async (lpo: LocalPurchaseOrder) => {
    setLpoError("");
    try {
      await DataService.sendLPO(lpo.id);
      await loadAll();
    } catch (error) {
      setLpoError(error instanceof Error ? error.message : "Could not send this purchase order.");
    }
  };

  const handleAddLpoItem = () => {
    const first = products[0];
    setLpoItems((items) => [...items, {
      product_id: first?.id ?? "",
      product_name: "",
      quantity: 10,
      cost: first?.cost_cents ?? 0,
    }]);
  };

  const handleCreateLpoSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSupplierId || lpoItems.length === 0) return;

    const total = lpoItems.reduce((s, it) => s + it.quantity * it.cost, 0);
    const payload = {
      supplier_id: selectedSupplierId,
      expected_date: expectedDate,
      total_amount: total,
      items: lpoItems.map((item) => {
        const product = products.find((p) => p.id === item.product_id);
        return {
          ...(item.product_id ? { product_id: item.product_id } : {}),
          product_name: item.product_id ? product?.name ?? item.product_name : item.product_name.trim(),
          quantity_ordered: item.quantity,
          unit_cost: item.cost,
        };
      }),
    };

    setLpoError("");
    try {
      await DataService.createLPO(payload);
      setShowLpoModal(false);
      setLpoItems([]);
      await loadAll();
    } catch (error) {
      setLpoError(error instanceof Error ? error.message : "Could not create this purchase order.");
    }
  };

  return (
    <div style={styles.container}>
      {/* Top Header */}
      <div style={styles.topHeader}>
        <div>
          <h1 style={styles.pageTitle}>Procurement &amp; Supplier Management</h1>
          <div style={styles.pageSubtitle}>
            Local Purchase Orders (LPO), supplier accounts, and inventory receiving
          </div>
        </div>

        <div style={styles.headerActions}>
          {activeTab === "suppliers" ? (
            <button
              style={styles.btnPrimary}
              onClick={() => setShowSupplierModal(true)}
            >
              <Plus size={16} />
              <span>Add Supplier</span>
            </button>
          ) : (
            <button
              style={styles.btnPrimary}
              onClick={() => {
                setLpoItems([]);
                handleAddLpoItem();
                setShowLpoModal(true);
              }}
            >
              <Plus size={16} />
              <span>Create LPO</span>
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div style={styles.tabsRow}>
        <button
          style={{
            ...styles.tabBtn,
            ...(activeTab === "lpo" ? styles.tabBtnActive : {}),
          }}
          onClick={() => setActiveTab("lpo")}
        >
          <FileCheck size={16} />
          <span>Local Purchase Orders ({lpos.length})</span>
        </button>

        <button
          style={{
            ...styles.tabBtn,
            ...(activeTab === "suppliers" ? styles.tabBtnActive : {}),
          }}
          onClick={() => setActiveTab("suppliers")}
        >
          <Building size={16} />
          <span>Suppliers Directory ({suppliers.length})</span>
        </button>

        <button
          style={{
            ...styles.tabBtn,
            ...(activeTab === "requisitions" ? styles.tabBtnActive : {}),
          }}
          onClick={() => setActiveTab("requisitions")}
        >
          <Truck size={16} />
          <span>Requisitions ({requisitions.length})</span>
        </button>
      </div>

      {activeTab === "lpo" && lpoError && (
        <div role="alert" style={{ color: "#fca5a5", background: "#451a1a", padding: 12, borderRadius: 8 }}>
          {lpoError}
        </div>
      )}

      {/* TAB 1: LPOs */}
      {activeTab === "lpo" && (
        <div style={styles.tableCard}>
          {loading ? (
            <div style={styles.loadingWrap}>Loading purchase orders...</div>
          ) : lpos.length === 0 ? (
            <div style={styles.emptyWrap}>No purchase orders created yet.</div>
          ) : (
            <table style={styles.table}>
              <thead>
                <tr style={styles.tableHeadRow}>
                  <th style={styles.th}>LPO Number</th>
                  <th style={styles.th}>Supplier</th>
                  <th style={styles.th}>Created Date</th>
                  <th style={{ ...styles.th, textAlign: "right" }}>Total Amount</th>
                  <th style={{ ...styles.th, textAlign: "center" }}>Status</th>
                  <th style={{ ...styles.th, textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {lpos.map((lpo) => {
                  const isReceived = lpo.status === "received";
                  return (
                    <tr key={lpo.id} style={styles.tableRow}>
                      <td style={styles.td}>
                        <div style={styles.lpoNumber}>{lpo.lpo_number}</div>
                        <div style={{ fontSize: 11, color: "#64748b" }}>
                          {lpo.items?.length || 0} line items
                        </div>
                      </td>

                      <td style={styles.td}>
                        <div style={{ fontWeight: 600, color: "#f8fafc" }}>
                          {lpo.supplier_name || "Supplier"}
                        </div>
                      </td>

                      <td style={styles.td}>
                        {new Date(lpo.created_at).toLocaleDateString()}
                      </td>

                      <td style={{ ...styles.td, textAlign: "right" }}>
                        <span style={styles.amountText}>
                          {formatMoney(lpo.total_amount)}
                        </span>
                      </td>

                      <td style={{ ...styles.td, textAlign: "center" }}>
                        <span
                          style={{
                            ...styles.statusBadge,
                            ...(isReceived
                              ? styles.statusReceived
                              : styles.statusSent),
                          }}
                        >
                          {lpo.status}
                        </span>
                      </td>

                      <td style={{ ...styles.td, textAlign: "right" }}>
                        {lpo.status === "draft" && (
                          <button
                            style={styles.receiveBtn}
                            onClick={() => handleSendLpo(lpo)}
                            title="Mark LPO as sent to supplier"
                          >
                            <Send size={14} />
                            <span>Mark Sent</span>
                          </button>
                        )}
                        {(lpo.status === "sent" || lpo.status === "partially_received") && (
                          <button
                            style={styles.receiveBtn}
                            onClick={() => handleReceiveGoods(lpo)}
                            title="Receive goods into inventory"
                          >
                            <PackageCheck size={14} />
                            <span>Receive Goods</span>
                          </button>
                        )}
                        {isReceived && (
                          <span style={styles.receivedTag}>
                            <CheckCircle2 size={13} color="#10b981" /> Received
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* TAB 2: SUPPLIERS */}
      {activeTab === "suppliers" && (
        <div style={styles.tableCard}>
          {suppliers.length === 0 ? (
            <div style={styles.emptyWrap}>No suppliers found.</div>
          ) : (
            <table style={styles.table}>
              <thead>
                <tr style={styles.tableHeadRow}>
                  <th style={styles.th}>Supplier Company</th>
                  <th style={styles.th}>Contact &amp; Email</th>
                  <th style={styles.th}>Payment Terms</th>
                  <th style={{ ...styles.th, textAlign: "center" }}>Lead Time</th>
                </tr>
              </thead>
              <tbody>
                {suppliers.map((s) => (
                  <tr key={s.id} style={styles.tableRow}>
                    <td style={styles.td}>
                      <span style={{ fontWeight: 600, color: "#f8fafc" }}>{s.name}</span>
                    </td>
                    <td style={styles.td}>{s.contact}</td>
                    <td style={styles.td}>
                      <span style={styles.termBadge}>{s.payment_terms}</span>
                    </td>
                    <td style={{ ...styles.td, textAlign: "center" }}>
                      {s.lead_time_days} days
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* TAB 3: REQUISITIONS */}
      {activeTab === "requisitions" && (
        <div style={styles.tableCard}>
          <table style={styles.table}>
            <thead>
              <tr style={styles.tableHeadRow}>
                <th style={styles.th}>Requisition ID</th>
                <th style={styles.th}>Requested By</th>
                <th style={styles.th}>Store Branch</th>
                <th style={styles.th}>Notes</th>
                <th style={{ ...styles.th, textAlign: "center" }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {requisitions.map((r) => (
                <tr key={r.id} style={styles.tableRow}>
                  <td style={styles.td}>
                    <span style={styles.lpoNumber}>{r.id}</span>
                  </td>
                  <td style={styles.td}>{r.requested_by_name || "Manager"}</td>
                  <td style={styles.td}>{r.store_name || "Main Store"}</td>
                  <td style={styles.td}>{r.notes || "Stock replenishment"}</td>
                  <td style={{ ...styles.td, textAlign: "center" }}>
                    <span style={styles.statusReceived}>{r.status}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Supplier Modal */}
      {showSupplierModal && (
        <div className="modal-overlay">
          <div style={styles.modalBox}>
            <div style={styles.modalHeader}>
              <div style={{ fontWeight: 700, fontSize: 16 }}>New Supplier Account</div>
              <button style={styles.closeBtn} onClick={() => setShowSupplierModal(false)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleCreateSupplier} style={styles.modalBody}>
              <div>
                <label style={styles.fieldLabel}>Supplier Name *</label>
                <input
                  style={styles.input}
                  placeholder="e.g. Brookside Dairies Ltd"
                  value={supName}
                  onChange={(e) => setSupName(e.target.value)}
                  required
                />
              </div>
              <div>
                <label style={styles.fieldLabel}>Contact (Phone / Email)</label>
                <input
                  style={styles.input}
                  placeholder="orders@supplier.co.ke"
                  value={supContact}
                  onChange={(e) => setSupContact(e.target.value)}
                />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <label style={styles.fieldLabel}>Payment Terms</label>
                  <select
                    style={styles.select}
                    value={supTerms}
                    onChange={(e) => setSupTerms(e.target.value)}
                  >
                    <option value="Net 30">Net 30 Days</option>
                    <option value="Net 15">Net 15 Days</option>
                    <option value="Cash on Delivery">Cash on Delivery</option>
                    <option value="Prepaid">Prepaid</option>
                  </select>
                </div>
                <div>
                  <label style={styles.fieldLabel}>Lead Time (Days)</label>
                  <input
                    type="number"
                    style={styles.input}
                    value={supLeadTime}
                    onChange={(e) => setSupLeadTime(e.target.value)}
                  />
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 12 }}>
                <button
                  type="button"
                  style={styles.btnSecondary}
                  onClick={() => setShowSupplierModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" style={styles.btnPrimary}>
                  Save Supplier
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* LPO Modal */}
      {showLpoModal && (
        <div className="modal-overlay">
          <div style={{ ...styles.modalBox, maxWidth: 560 }}>
            <div style={styles.modalHeader}>
              <div style={{ fontWeight: 700, fontSize: 16 }}>Create Local Purchase Order (LPO)</div>
              <button style={styles.closeBtn} onClick={() => setShowLpoModal(false)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleCreateLpoSubmit} style={styles.modalBody}>
              {lpoError && (
                <div role="alert" style={{ color: "#fca5a5", background: "#451a1a", padding: 12, borderRadius: 8 }}>
                  {lpoError}
                </div>
              )}
              <div>
                <label style={styles.fieldLabel}>Select Supplier</label>
                <select
                  style={styles.select}
                  value={selectedSupplierId}
                  onChange={(e) => setSelectedSupplierId(e.target.value)}
                  required
                >
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.payment_terms})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label style={styles.fieldLabel}>Expected Delivery Date</label>
                <input
                  type="date"
                  style={styles.input}
                  value={expectedDate}
                  onChange={(e) => setExpectedDate(e.target.value)}
                  required
                />
              </div>

              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                  <label style={styles.fieldLabel}>Purchase Items</label>
                  <button
                    type="button"
                    style={{ background: "transparent", color: "#3b82f6", fontSize: 12, fontWeight: 600 }}
                    onClick={handleAddLpoItem}
                  >
                    + Add Item
                  </button>
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 220, overflowY: "auto" }}>
                  {lpoItems.map((item, idx) => (
                    <div key={idx} style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr auto", gap: 8, alignItems: "center" }}>
                      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                        <select
                          style={styles.select}
                          value={item.product_id}
                          onChange={(e) => {
                            const productId = e.target.value;
                            const product = products.find((p) => p.id === productId);
                            setLpoItems((items) => items.map((line, lineIndex) =>
                              lineIndex === idx
                                ? {
                                  ...line,
                                  product_id: productId,
                                  product_name: product?.name ?? "",
                                  cost: product ? product.cost_cents : line.cost,
                                }
                                : line
                            ));
                          }}
                        >
                          <option value="">Manual item (not in catalog)</option>
                          {products.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                        {!item.product_id && (
                          <input
                            type="text"
                            style={styles.input}
                            placeholder="Manual item description"
                            value={item.product_name}
                            onChange={(e) => {
                              const productName = e.target.value;
                              setLpoItems((items) => items.map((line, lineIndex) =>
                                lineIndex === idx ? { ...line, product_name: productName } : line
                              ));
                            }}
                            required
                          />
                        )}
                      </div>

                      <input
                        type="number"
                        min="1"
                        style={styles.input}
                        placeholder="Qty"
                        value={item.quantity}
                        onChange={(e) => {
                          const quantity = parseInt(e.target.value, 10) || 1;
                          setLpoItems((items) => items.map((line, lineIndex) =>
                            lineIndex === idx ? { ...line, quantity } : line
                          ));
                        }}
                      />

                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        style={styles.input}
                        placeholder="Cost"
                        value={item.cost / 100}
                        onChange={(e) => {
                          const cost = Math.round(parseFloat(e.target.value || "0") * 100);
                          setLpoItems((items) => items.map((line, lineIndex) =>
                            lineIndex === idx ? { ...line, cost } : line
                          ));
                        }}
                      />

                      <button
                        type="button"
                        style={{ background: "transparent", color: "#ef4444" }}
                        onClick={() => setLpoItems((items) => items.filter((_, i) => i !== idx))}
                      >
                        <X size={16} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
                <button
                  type="button"
                  style={styles.btnSecondary}
                  onClick={() => setShowLpoModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" style={styles.btnPrimary} disabled={lpoItems.length === 0 || !selectedSupplierId}>
                  Generate LPO
                </button>
              </div>
            </form>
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
    backgroundColor: "#09090b",
    minHeight: "100%",
  },
  topHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  },
  pageTitle: {
    fontSize: 22,
    fontWeight: 900,
    color: "#f4f4f5",
    letterSpacing: "0.02em",
  },
  pageSubtitle: {
    fontSize: 12.5,
    color: "#71717a",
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
    border: "1px solid #ef4444",
    padding: "9px 16px",
    borderRadius: 6,
    fontSize: 12.5,
    fontWeight: 800,
    cursor: "pointer",
    boxShadow: "0 4px 14px rgba(220, 38, 38, 0.4)",
  },
  btnSecondary: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#18181b",
    border: "1px solid #27272a",
    color: "#f4f4f5",
    padding: "8px 14px",
    borderRadius: 6,
    fontSize: 12.5,
    fontWeight: 700,
    cursor: "pointer",
  },
  tabsRow: {
    display: "flex",
    gap: 8,
    borderBottom: "1px solid #27272a",
    paddingBottom: 8,
  },
  tabBtn: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "8px 14px",
    borderRadius: 6,
    background: "transparent",
    color: "#a1a1aa",
    fontSize: 12.5,
    fontWeight: 600,
    border: "none",
    cursor: "pointer",
  },
  tabBtnActive: {
    backgroundColor: "#18181b",
    color: "#ef4444",
    fontWeight: 700,
    borderBottom: "2px solid #dc2626",
  },
  tableCard: {
    backgroundColor: "#121215",
    border: "1px solid #27272a",
    borderRadius: 8,
    overflow: "hidden",
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    fontSize: 12.5,
  },
  tableHeadRow: {
    backgroundColor: "#18181b",
    borderBottom: "1px solid #27272a",
  },
  th: {
    textAlign: "left",
    padding: "10px 14px",
    color: "#a1a1aa",
    fontSize: 11,
    fontWeight: 800,
    letterSpacing: "0.04em",
  },
  tableRow: {
    borderBottom: "1px solid #27272a",
  },
  td: {
    padding: "11px 14px",
    color: "#e4e4e7",
  },
  lpoNumber: {
    fontFamily: "'JetBrains Mono', monospace",
    fontWeight: 800,
    color: "#f4f4f5",
  },
  amountText: {
    fontFamily: "'JetBrains Mono', monospace",
    fontWeight: 800,
    color: "#ef4444",
  },
  statusBadge: {
    display: "inline-block",
    padding: "2px 7px",
    borderRadius: 4,
    fontSize: 10,
    fontWeight: 800,
    textTransform: "uppercase",
    letterSpacing: "0.04em",
  },
  statusReceived: {
    backgroundColor: "rgba(34, 197, 94, 0.12)",
    color: "#4ade80",
  },
  statusSent: {
    backgroundColor: "rgba(220, 38, 38, 0.15)",
    color: "#ef4444",
  },
  receiveBtn: {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#dc2626",
    color: "#fff",
    border: "1px solid #ef4444",
    padding: "5px 10px",
    borderRadius: 4,
    fontSize: 11.5,
    fontWeight: 700,
    cursor: "pointer",
  },
  receivedTag: {
    display: "inline-flex",
    alignItems: "center",
    gap: 4,
    color: "#4ade80",
    fontSize: 11.5,
    fontWeight: 700,
  },
  termBadge: {
    backgroundColor: "#18181b",
    border: "1px solid #27272a",
    padding: "2px 7px",
    borderRadius: 4,
    fontSize: 10.5,
    color: "#a1a1aa",
    fontWeight: 600,
  },
  modalBox: {
    backgroundColor: "#121215",
    border: "1px solid #27272a",
    borderRadius: 8,
    width: "100%",
    maxWidth: 480,
    overflow: "hidden",
  },
  modalHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "14px 18px",
    borderBottom: "1px solid #27272a",
    backgroundColor: "#18181b",
  },
  closeBtn: {
    width: 28,
    height: 28,
    borderRadius: 4,
    background: "#27272a",
    border: "none",
    color: "#a1a1aa",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
  },
  modalBody: {
    padding: 18,
    display: "flex",
    flexDirection: "column",
    gap: 12,
  },
  fieldLabel: {
    display: "block",
    fontSize: 11,
    fontWeight: 700,
    color: "#a1a1aa",
    marginBottom: 4,
  },
  input: {
    backgroundColor: "#09090b",
    border: "1px solid #27272a",
    borderRadius: 6,
    padding: "7px 10px",
    color: "#f4f4f5",
    fontSize: 12.5,
    outline: "none",
    width: "100%",
    boxSizing: "border-box",
  },
  select: {
    backgroundColor: "#09090b",
    border: "1px solid #27272a",
    borderRadius: 6,
    padding: "7px 10px",
    color: "#f4f4f5",
    fontSize: 12.5,
    outline: "none",
    width: "100%",
  },
  loadingWrap: {
    padding: 40,
    textAlign: "center",
    color: "#71717a",
  },
  emptyWrap: {
    padding: 40,
    textAlign: "center",
    color: "#71717a",
  },
};
