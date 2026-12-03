import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { LocalPurchaseOrder, Product, PurchaseRequisition, Supplier } from "@/types";
import { DataService } from "@/api/dataService";
import { formatMoney } from "@/hooks/money";
import CreateLPOModal from "@/features/procurement/components/CreateLPOModal";
import CreateSupplierModal from "@/features/procurement/components/CreateSupplierModal";
import { useAuthStore } from "@/store/authStore";
import {
  Truck,
  Plus,
  Building,
  FileCheck,
  CheckCircle2,
  Send,
} from "lucide-react";

export default function Procurement() {
  const navigate = useNavigate();
  const userRole = useAuthStore((state) => state.user?.role);
  const canApproveRequisitions = userRole === "admin" || userRole === "manager";
  const [lpos, setLpos] = useState<LocalPurchaseOrder[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [requisitions, setRequisitions] = useState<PurchaseRequisition[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [lpoError, setLpoError] = useState("");
  const [requisitionError, setRequisitionError] = useState("");

  const [activeTab, setActiveTab] = useState<"lpo" | "suppliers" | "requisitions">("lpo");

  // Modals
  const [showSupplierModal, setShowSupplierModal] = useState(false);
  const [showLpoModal, setShowLpoModal] = useState(false);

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
    setLoading(false);
  }

  const handleSendLpo = async (lpo: LocalPurchaseOrder) => {
    setLpoError("");
    try {
      await DataService.sendLPO(lpo.id);
      await loadAll();
    } catch (error) {
      setLpoError(error instanceof Error ? error.message : "Could not send this purchase order.");
    }
  };

  const handleRequisitionAction = async (requisition: PurchaseRequisition, action: "approve" | "reject") => {
    setRequisitionError("");
    try {
      await DataService.transitionRequisition(requisition.id, action);
      await loadAll();
    } catch (error) {
      setRequisitionError(error instanceof Error ? error.message : `Could not ${action} this requisition.`);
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
                setLpoError("");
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
                        <div style={{ fontSize: 11, color: "var(--hagon-text-muted)" }}>
                          {lpo.items?.length || 0} line items
                        </div>
                      </td>

                      <td style={styles.td}>
                        <div style={{ fontWeight: 600, color: "var(--hagon-text-pure)" }}>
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
                            onClick={() => navigate(`/grn?po_id=${encodeURIComponent(lpo.id)}`)}
                            title="Record a delivery and send it for quality inspection"
                          >
                            <FileCheck size={14} />
                            <span>Record GRN</span>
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
                      <span style={{ fontWeight: 600, color: "var(--hagon-text-pure)" }}>{s.name}</span>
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
          {requisitionError && <div role="alert" style={styles.errorMessage}>{requisitionError}</div>}
          <table style={styles.table}>
            <thead>
              <tr style={styles.tableHeadRow}>
                <th style={styles.th}>Requisition ID</th>
                <th style={styles.th}>Requested By</th>
                <th style={styles.th}>Store Branch</th>
                <th style={styles.th}>Notes</th>
                <th style={{ ...styles.th, textAlign: "center" }}>Status</th>
                {canApproveRequisitions && <th style={{ ...styles.th, textAlign: "right" }}>Approval</th>}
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
                  {canApproveRequisitions && <td style={{ ...styles.td, textAlign: "right" }}>
                    {r.status === "pending_approval" && <div style={styles.approvalActions}>
                      <button type="button" style={styles.approveButton} onClick={() => void handleRequisitionAction(r, "approve")}>Approve</button>
                      <button type="button" style={styles.rejectButton} onClick={() => void handleRequisitionAction(r, "reject")}>Reject</button>
                    </div>}
                  </td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showSupplierModal && <CreateSupplierModal onClose={() => setShowSupplierModal(false)} onCreated={() => { setShowSupplierModal(false); void loadAll(); }} />}
      {showLpoModal && <CreateLPOModal suppliers={suppliers} products={products} requisitions={requisitions} onClose={() => setShowLpoModal(false)} onCreated={() => { setShowLpoModal(false); void loadAll(); }} />}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    padding: "22px 28px",
    display: "flex",
    flexDirection: "column",
    gap: 18,
    backgroundColor: "var(--hagon-bg)",
    color: "var(--hagon-text-main)",
    minHeight: "100%",
  },
  topHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 16,
    flexWrap: "wrap",
  },
  pageTitle: {
    fontSize: 22,
    fontWeight: 800,
    color: "var(--hagon-text-pure)",
    letterSpacing: "-0.02em",
    margin: 0,
  },
  pageSubtitle: {
    fontSize: 12.5,
    color: "var(--hagon-text-muted)",
    marginTop: 5,
  },
  headerActions: {
    display: "flex",
    gap: 10,
  },
  btnPrimary: {
    display: "flex",
    alignItems: "center",
    gap: 7,
    backgroundColor: "var(--hagon-primary)",
    color: "#ffffff",
    border: "1px solid var(--hagon-primary)",
    padding: "10px 15px",
    borderRadius: 6,
    fontSize: 12,
    fontWeight: 800,
    cursor: "pointer",
  },
  tabsRow: {
    display: "flex",
    gap: 7,
    borderBottom: "1px solid var(--hagon-border)",
    paddingBottom: 9,
    overflowX: "auto",
  },
  tabBtn: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "9px 13px",
    borderRadius: 6,
    background: "transparent",
    color: "var(--hagon-text-muted)",
    fontSize: 11.5,
    fontWeight: 650,
    border: "1px solid transparent",
    cursor: "pointer",
    whiteSpace: "nowrap",
  },
  tabBtnActive: {
    backgroundColor: "var(--hagon-primary-soft)",
    color: "var(--hagon-primary)",
    fontWeight: 800,
    border: "1px solid var(--hagon-primary)",
  },
  tableCard: {
    backgroundColor: "var(--hagon-surface-1)",
    border: "1px solid var(--hagon-border)",
    borderRadius: 8,
    overflowX: "auto",
    overflowY: "hidden",
  },
  table: {
    width: "100%",
    minWidth: 760,
    borderCollapse: "collapse",
    fontSize: 12.5,
  },
  tableHeadRow: {
    backgroundColor: "var(--hagon-surface-2)",
    borderBottom: "1px solid var(--hagon-border-strong)",
  },
  th: {
    textAlign: "left",
    padding: "11px 14px",
    color: "var(--hagon-text-muted)",
    fontSize: 10.5,
    fontWeight: 800,
    letterSpacing: "0.055em",
    whiteSpace: "nowrap",
  },
  tableRow: {
    borderBottom: "1px solid var(--hagon-border)",
    transition: "background-color .15s ease",
  },
  td: {
    padding: "12px 14px",
    color: "var(--hagon-text-main)",
  },
  lpoNumber: {
    fontFamily: "'JetBrains Mono', monospace",
    fontWeight: 800,
    color: "var(--hagon-text-pure)",
  },
  amountText: {
    fontFamily: "'JetBrains Mono', monospace",
    fontWeight: 800,
    color: "var(--hagon-primary)",
  },
  statusBadge: {
    display: "inline-block",
    padding: "4px 8px",
    borderRadius: 4,
    fontSize: 9.5,
    fontWeight: 800,
    textTransform: "uppercase",
    letterSpacing: "0.04em",
  },
  statusReceived: {
    backgroundColor: "rgba(34, 197, 94, 0.12)",
    color: "#4ade80",
    padding: "4px 8px",
    borderRadius: 4,
    fontSize: 10,
    fontWeight: 750,
    display: "inline-block",
  },
  statusSent: {
    backgroundColor: "var(--hagon-primary-soft)",
    color: "var(--hagon-primary)",
  },
  receiveBtn: {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    backgroundColor: "var(--hagon-primary-soft)",
    color: "var(--hagon-primary)",
    border: "1px solid var(--hagon-primary)",
    padding: "6px 10px",
    borderRadius: 5,
    fontSize: 11,
    fontWeight: 750,
    cursor: "pointer",
    whiteSpace: "nowrap",
  },
  receivedTag: {
    display: "inline-flex",
    alignItems: "center",
    gap: 5,
    color: "#4ade80",
    fontSize: 11,
    fontWeight: 750,
  },
  approvalActions: {
    display: "flex",
    justifyContent: "flex-end",
    gap: 6,
  },
  approveButton: {
    border: "1px solid rgba(34,197,94,.4)",
    borderRadius: 5,
    background: "rgba(22,101,52,.35)",
    color: "#4ade80",
    padding: "6px 9px",
    fontSize: 10.5,
    fontWeight: 750,
    cursor: "pointer",
  },
  rejectButton: {
    border: "1px solid rgba(239,68,68,.4)",
    borderRadius: 5,
    background: "rgba(153,27,27,.25)",
    color: "#f87171",
    padding: "6px 9px",
    fontSize: 10.5,
    fontWeight: 750,
    cursor: "pointer",
  },
  errorMessage: {
    margin: 12,
    padding: 11,
    border: "1px solid rgba(239,68,68,.4)",
    borderRadius: 6,
    background: "rgba(127,29,29,.25)",
    color: "#fecaca",
    fontSize: 12,
  },
  termBadge: {
    backgroundColor: "var(--hagon-surface-2)",
    border: "1px solid var(--hagon-border)",
    padding: "4px 8px",
    borderRadius: 4,
    fontSize: 10.5,
    color: "var(--hagon-text-muted)",
    fontWeight: 650,
    display: "inline-block",
  },
  loadingWrap: {
    padding: 42,
    textAlign: "center",
    color: "var(--hagon-text-muted)",
    fontSize: 12,
  },
  emptyWrap: {
    padding: 42,
    textAlign: "center",
    color: "var(--hagon-text-muted)",
    fontSize: 12,
  },
};
