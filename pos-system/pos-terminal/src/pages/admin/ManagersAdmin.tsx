import React, { useEffect, useState } from "react";
import { RoleInfo, Store, User } from "@/types";
import { DataService } from "@/api/dataService";
import StaffModal from "@/features/staff/components/StaffModal";
import {
  Users,
  UserPlus,
  ShieldCheck,
  Store as StoreIcon,
  Plus,
  CheckCircle,
  XCircle,
  Building,
  Key,
} from "lucide-react";

export default function ManagersAdmin() {
  const [users, setUsers] = useState<User[]>([]);
  const [roles, setRoles] = useState<RoleInfo[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<"staff" | "stores" | "roles">("staff");
  const [showStaffModal, setShowStaffModal] = useState(false);

  // New store form state
  const [showNewStore, setShowNewStore] = useState(false);
  const [newStoreName, setNewStoreName] = useState("");
  const [newStoreLocation, setNewStoreLocation] = useState("");
  const [storeError, setStoreError] = useState<string | null>(null);

  useEffect(() => {
    loadAll();
  }, []);

  async function loadAll() {
    setLoading(true);
    setLoadError(null);
    try {
      const [uList, rList, sList] = await Promise.all([
        DataService.getUsers(),
        DataService.getRoles(),
        DataService.getStores(),
      ]);
      setUsers(uList);
      setRoles(rList);
      setStores(sList);
    } catch (error) {
      console.error("Failed to load staff administration data:", error);
      setLoadError("Could not load staff, roles, or stores. Please retry.");
    } finally {
      setLoading(false);
    }
  }

  const handleCreateStaff = async (userData: {
    name: string;
    email: string;
    password: string;
    role_id: string;
    store_id: string;
  }) => {
    setActionError(null);
    try {
      await DataService.createUser(userData);
      await loadAll();
    } catch (error) {
      console.error("Failed to create staff account:", error);
      throw error;
    }
  };

  const handleToggleUserActive = async (u: User) => {
    setActionError(null);
    try {
      await DataService.toggleUserActive(u.id, u.active);
      await loadAll();
    } catch (error) {
      console.error("Failed to update staff account:", error);
      setActionError("Could not update this account. Please try again.");
    }
  };

  const handleCreateStore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStoreName.trim()) {
      setStoreError("Store name is required.");
      return;
    }
    setStoreError(null);
    try {
      await DataService.createStore(newStoreName.trim(), newStoreLocation.trim());
      setNewStoreName("");
      setNewStoreLocation("");
      setShowNewStore(false);
      loadAll();
    } catch (err: any) {
      setStoreError(err?.response?.data?.error || "Failed to create store.");
    }
  };

  return (
    <div className="hagon-staff-admin" style={styles.container}>
      {loadError && (
        <div role="alert" style={styles.errorText}>
          {loadError}{" "}
          <button type="button" style={styles.retryBtn} onClick={() => void loadAll()}>
            Retry
          </button>
        </div>
      )}
      {actionError && <div role="alert" style={styles.errorText}>{actionError}</div>}
      {/* Top Header */}
      <div style={styles.topHeader}>
        <div>
          <h1 style={styles.pageTitle}>Managers &amp; Staff Administration</h1>
          <div style={styles.pageSubtitle}>
            Role-based access control (RBAC), multi-store branch management, and employee credentials
          </div>
        </div>

        <div style={styles.headerActions}>
          {activeTab === "staff" && (
            <button
              style={styles.btnPrimary}
              onClick={() => setShowStaffModal(true)}
            >
              <UserPlus size={16} />
              <span>Add Staff Member</span>
            </button>
          )}

          {activeTab === "stores" && (
            <button
              style={styles.btnPrimary}
              onClick={() => setShowNewStore(true)}
            >
              <Plus size={16} />
              <span>Add Store Branch</span>
            </button>
          )}
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="staff-tabs" style={styles.tabsRow}>
        <button
          style={{
            ...styles.tabBtn,
            ...(activeTab === "staff" ? styles.tabBtnActive : {}),
          }}
          onClick={() => setActiveTab("staff")}
        >
          <Users size={16} />
          <span>Staff Accounts ({users.length})</span>
        </button>

        <button
          style={{
            ...styles.tabBtn,
            ...(activeTab === "stores" ? styles.tabBtnActive : {}),
          }}
          onClick={() => setActiveTab("stores")}
        >
          <Building size={16} />
          <span>Store Branches ({stores.length})</span>
        </button>

        <button
          style={{
            ...styles.tabBtn,
            ...(activeTab === "roles" ? styles.tabBtnActive : {}),
          }}
          onClick={() => setActiveTab("roles")}
        >
          <Key size={16} />
          <span>Roles &amp; Permissions</span>
        </button>
      </div>

      {/* TAB 1: STAFF ACCOUNTS */}
      {activeTab === "staff" && (
        <div className="staff-table-card" style={styles.tableCard}>
          {loading ? (
            <div style={styles.loadingWrap}>Loading team accounts...</div>
          ) : users.length === 0 ? (
            <div style={styles.emptyWrap}>No staff accounts found.</div>
          ) : (
            <table style={styles.table}>
              <thead>
                <tr style={styles.tableHeadRow}>
                  <th style={styles.th}>Staff Member</th>
                  <th style={styles.th}>Email Address</th>
                  <th style={styles.th}>Role / Privilege</th>
                  <th style={styles.th}>Assigned Store Branch</th>
                  <th style={{ ...styles.th, textAlign: "center" }}>Account Status</th>
                  <th style={{ ...styles.th, textAlign: "right" }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const roleLabel = (u.role_name || u.role || u.role_id?.replace(/^role-/, "") || "unknown")
                    .toString()
                    .toLowerCase();
                  return (
                    <tr key={u.id} style={styles.tableRow}>
                      <td style={styles.td}>
                        <div style={styles.userName}>{u.name}</div>
                        <div style={styles.userJoined}>
                          Joined {u.created_at ? new Date(u.created_at).toLocaleDateString() : "Active"}
                        </div>
                      </td>

                      <td style={styles.td}>
                        <span style={styles.userEmail}>{u.email}</span>
                      </td>

                      <td style={styles.td}>
                        <span
                          style={{
                            ...styles.roleBadge,
                            ...(roleLabel === "admin"
                              ? styles.roleBadgeAdmin
                              : roleLabel === "manager"
                              ? styles.roleBadgeManager
                              : roleLabel === "quality_control_officer"
                              ? styles.roleBadgeManager
                              : styles.roleBadgeCashier),
                          }}
                        >
                          {roleLabel.toUpperCase().replace(/_/g, " ")}
                        </span>
                      </td>

                      <td style={styles.td}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <StoreIcon size={14} color="var(--hagon-red-hover)" />
                          <span>{u.store_name || "Not assigned"}</span>
                        </div>
                      </td>

                      <td style={{ ...styles.td, textAlign: "center" }}>
                        {u.active ? (
                          <span style={styles.statusActive}>
                            <CheckCircle size={12} /> Active
                          </span>
                        ) : (
                          <span style={styles.statusDisabled}>
                            <XCircle size={12} /> Disabled
                          </span>
                        )}
                      </td>

                      <td style={{ ...styles.td, textAlign: "right" }}>
                        <button
                          style={{
                            ...styles.toggleBtn,
                            ...(u.active ? styles.toggleBtnDisable : styles.toggleBtnEnable),
                          }}
                          onClick={() => void handleToggleUserActive(u)}
                          disabled={loading}
                        >
                          {u.active ? "Disable Account" : "Re-Enable"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* TAB 2: STORE BRANCHES */}
      {activeTab === "stores" && (
        <div style={styles.tabContent}>
          {showNewStore && (
            <form onSubmit={handleCreateStore} style={styles.inlineFormCard}>
              <div style={{ fontWeight: 700, fontSize: 14, color: "var(--hagon-text-pure)", marginBottom: 8 }}>
                Add New Store Branch
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div>
                  <label style={styles.fieldLabel}>Branch / Store Name *</label>
                  <input
                    style={styles.input}
                    placeholder="e.g. Mombasa Port Branch"
                    value={newStoreName}
                    onChange={(e) => setNewStoreName(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label style={styles.fieldLabel}>Location Address</label>
                  <input
                    style={styles.input}
                    placeholder="e.g. Nyali Plaza, Mombasa"
                    value={newStoreLocation}
                    onChange={(e) => setNewStoreLocation(e.target.value)}
                  />
                </div>
              </div>
              {storeError && <div style={styles.errorText}>{storeError}</div>}
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 12 }}>
                <button
                  type="button"
                  style={styles.btnSecondary}
                  onClick={() => setShowNewStore(false)}
                >
                  Cancel
                </button>
                <button type="submit" style={styles.btnPrimary}>
                  Save Store
                </button>
              </div>
            </form>
          )}

          <div className="staff-stores-grid" style={styles.storesGrid}>
            {stores.map((s) => (
              <div key={s.id} style={styles.storeCard}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <div style={styles.storeIconWrap}>
                    <Building size={20} color="var(--hagon-red-hover)" />
                  </div>
                  <div>
                    <div style={styles.storeCardTitle}>{s.name}</div>
                    <div style={styles.storeCardLocation}>{s.location || "Nairobi"}</div>
                  </div>
                </div>

                <div style={styles.storeCardMeta}>
                  <span>Staff Assigned: {users.filter((u) => u.store_id === s.id).length} members</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: ROLES & PERMISSIONS */}
      {activeTab === "roles" && (
        <div style={styles.tabContent}>
          <div className="staff-roles-grid" style={styles.rolesGrid}>
            {[
              {
                role: "Admin",
                desc: "Complete business control: Staff administration, financial audits, catalog updates, void reversals, and branch settings.",
                permissions: [
                  "All POS till functions",
                  "Create, edit, & deactivate products",
                  "Adjust inventory & view valuation",
                  "Add & manage staff credentials",
                  "Void sales & issue returns",
                  "Procurement & LPO approval",
                  "Full sales and analytics reports",
                ],
              },
              {
                role: "Store Manager",
                desc: "Manages day-to-day store operations, checkout tills, inventory counts, and sales reports.",
                permissions: [
                  "All POS till functions",
                  "Quick stock adjustments & restock audits",
                  "Create purchase requisitions",
                  "Process customer returns & refunds",
                  "View shift sales reports",
                ],
              },
              {
                role: "Cashier",
                desc: "Dedicated to fast customer checkout, barcode scanning, payment processing, and receipt printing.",
                permissions: [
                  "Till sales & barcode scanning",
                  "Cash, Card, M-Pesa payments",
                  "Thermal & A4 receipt printing",
                  "Cart hold & recall",
                ],
              },
              {
                role: "Procurement / Storekeeper",
                desc: "Handles supplier interactions, stock deliveries, purchase requisitions, and LPOs.",
                permissions: [
                  "Create & manage LPOs",
                  "Receive inventory deliveries",
                  "Supplier database management",
                  "Stock valuation monitoring",
                ],
              },
            ].map((r) => (
              <div key={r.role} style={styles.roleCard}>
                <div style={styles.roleCardHeader}>
                  <ShieldCheck size={20} color="var(--hagon-red-hover)" />
                  <span style={styles.roleCardTitle}>{r.role}</span>
                </div>
                <p style={styles.roleCardDesc}>{r.desc}</p>
                <div style={styles.permList}>
                  {r.permissions.map((p, i) => (
                    <div key={i} style={styles.permItem}>
                      <CheckCircle size={13} color="#10b981" />
                      <span>{p}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Staff Modal */}
      {showStaffModal && (
        <StaffModal
          roles={roles}
          stores={stores}
          onClose={() => setShowStaffModal(false)}
          onSave={handleCreateStaff}
        />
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
    backgroundColor: "var(--hagon-bg)",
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
    color: "var(--hagon-text-main)",
    letterSpacing: "0.02em",
  },
  pageSubtitle: {
    fontSize: 12.5,
    color: "var(--hagon-text-dark)",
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
    backgroundColor: "var(--hagon-red)",
    color: "#fff",
    border: "1px solid var(--hagon-red-hover)",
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
    backgroundColor: "var(--hagon-surface-2)",
    border: "1px solid var(--hagon-border)",
    color: "var(--hagon-text-main)",
    padding: "8px 14px",
    borderRadius: 6,
    fontSize: 12.5,
    fontWeight: 700,
    cursor: "pointer",
  },
  tabsRow: {
    display: "flex",
    gap: 8,
    borderBottom: "1px solid var(--hagon-border)",
    paddingBottom: 8,
  },
  tabBtn: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "8px 14px",
    borderRadius: 6,
    background: "transparent",
    color: "var(--hagon-text-muted)",
    fontSize: 12.5,
    fontWeight: 600,
    border: "none",
    cursor: "pointer",
  },
  tabBtnActive: {
    backgroundColor: "var(--hagon-surface-2)",
    color: "var(--hagon-red-hover)",
    fontWeight: 700,
    borderBottom: "2px solid #dc2626",
  },
  tableCard: {
    backgroundColor: "var(--hagon-surface-1)",
    border: "1px solid var(--hagon-border)",
    borderRadius: 8,
    overflow: "hidden",
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    fontSize: 12.5,
  },
  tableHeadRow: {
    backgroundColor: "var(--hagon-surface-2)",
    borderBottom: "1px solid var(--hagon-border)",
  },
  th: {
    textAlign: "left",
    padding: "10px 14px",
    color: "var(--hagon-text-muted)",
    fontSize: 11,
    fontWeight: 800,
    letterSpacing: "0.04em",
  },
  tableRow: {
    borderBottom: "1px solid var(--hagon-border)",
  },
  td: {
    padding: "11px 14px",
    color: "var(--hagon-text-main)",
  },
  userName: {
    fontWeight: 700,
    color: "var(--hagon-text-main)",
  },
  userJoined: {
    fontSize: 10.5,
    color: "var(--hagon-text-dark)",
  },
  userEmail: {
    color: "var(--hagon-text-muted)",
    fontFamily: "'JetBrains Mono', monospace",
    fontSize: 11.5,
  },
  roleBadge: {
    display: "inline-block",
    padding: "2px 7px",
    borderRadius: 4,
    fontSize: 10.5,
    fontWeight: 800,
    letterSpacing: "0.04em",
  },
  roleBadgeAdmin: {
    backgroundColor: "var(--hagon-red-subtle)",
    color: "var(--hagon-red-hover)",
  },
  roleBadgeManager: {
    backgroundColor: "rgba(34, 197, 94, 0.12)",
    color: "#4ade80",
  },
  roleBadgeCashier: {
    backgroundColor: "rgba(234, 179, 8, 0.12)",
    color: "#facc15",
  },
  statusActive: {
    display: "inline-flex",
    alignItems: "center",
    gap: 4,
    color: "#4ade80",
    fontSize: 11.5,
    fontWeight: 700,
  },
  statusDisabled: {
    display: "inline-flex",
    alignItems: "center",
    gap: 4,
    color: "var(--hagon-red-hover)",
    fontSize: 11.5,
    fontWeight: 700,
  },
  toggleBtn: {
    padding: "4px 8px",
    borderRadius: 4,
    fontSize: 11,
    fontWeight: 700,
    cursor: "pointer",
  },
  toggleBtnDisable: {
    background: "rgba(239, 68, 68, 0.15)",
    color: "var(--hagon-red-hover)",
    border: "1px solid rgba(239, 68, 68, 0.3)",
  },
  toggleBtnEnable: {
    background: "rgba(34, 197, 94, 0.12)",
    color: "#4ade80",
    border: "1px solid rgba(34, 197, 94, 0.25)",
  },
  tabContent: {
    display: "flex",
    flexDirection: "column",
    gap: 16,
  },
  inlineFormCard: {
    backgroundColor: "var(--hagon-surface-1)",
    border: "1px solid var(--hagon-border)",
    borderRadius: 8,
    padding: 16,
  },
  fieldLabel: {
    display: "block",
    fontSize: 11,
    fontWeight: 700,
    color: "var(--hagon-text-muted)",
    marginBottom: 4,
  },
  input: {
    backgroundColor: "var(--hagon-bg)",
    border: "1px solid var(--hagon-border)",
    borderRadius: 6,
    padding: "8px 12px",
    color: "var(--hagon-text-main)",
    fontSize: 12.5,
    outline: "none",
    width: "100%",
    boxSizing: "border-box",
  },
  errorText: {
    color: "var(--hagon-red-hover)",
    fontSize: 11.5,
    marginTop: 8,
  },
  storesGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))",
    gap: 16,
  },
  storeCard: {
    backgroundColor: "var(--hagon-surface-1)",
    border: "1px solid var(--hagon-border)",
    borderRadius: 8,
    padding: 16,
    display: "flex",
    flexDirection: "column",
    justifyContent: "space-between",
    gap: 16,
  },
  storeIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 8,
    backgroundColor: "var(--hagon-surface-2)",
    border: "1px solid var(--hagon-border)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  storeCardTitle: {
    fontSize: 14.5,
    fontWeight: 800,
    color: "var(--hagon-text-main)",
  },
  storeCardLocation: {
    fontSize: 11.5,
    color: "var(--hagon-text-dark)",
  },
  storeCardMeta: {
    fontSize: 11,
    color: "var(--hagon-text-dark)",
    borderTop: "1px solid var(--hagon-border)",
    paddingTop: 8,
  },
  rolesGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))",
    gap: 16,
  },
  roleCard: {
    backgroundColor: "var(--hagon-surface-1)",
    border: "1px solid var(--hagon-border)",
    borderRadius: 8,
    padding: 18,
    display: "flex",
    flexDirection: "column",
    gap: 12,
  },
  roleCardHeader: {
    display: "flex",
    alignItems: "center",
    gap: 10,
  },
  roleCardTitle: {
    fontSize: 15,
    fontWeight: 800,
    color: "var(--hagon-text-main)",
  },
  roleCardDesc: {
    fontSize: 12,
    color: "var(--hagon-text-dark)",
    lineHeight: 1.4,
  },
  permList: {
    display: "flex",
    flexDirection: "column",
    gap: 6,
    borderTop: "1px solid var(--hagon-border)",
    paddingTop: 10,
  },
  permItem: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    fontSize: 11.5,
    color: "var(--hagon-text-main)",
  },
  loadingWrap: {
    padding: 40,
    textAlign: "center",
    color: "var(--hagon-text-dark)",
  },
  emptyWrap: {
    padding: 40,
    textAlign: "center",
    color: "var(--hagon-text-dark)",
  },
  retryBtn: {
    marginLeft: 8,
    color: "var(--hagon-text-main)",
    textDecoration: "underline",
    background: "transparent",
    cursor: "pointer",
  },
};
