import React, { useEffect, useState } from "react";
import { RoleInfo, Store, User } from "@/types";
import { DataService } from "@/api/dataService";
import StaffModal from "@/components/StaffModal";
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
    const [uList, rList, sList] = await Promise.all([
      DataService.getUsers(),
      DataService.getRoles(),
      DataService.getStores(),
    ]);
    setUsers(uList);
    setRoles(rList);
    setStores(sList);
    setLoading(false);
  }

  const handleCreateStaff = async (userData: {
    name: string;
    email: string;
    password: string;
    role_id: string;
    store_id: string;
  }) => {
    await DataService.createUser(userData);
    loadAll();
  };

  const handleToggleUserActive = async (u: User) => {
    await DataService.toggleUserActive(u.id, u.active);
    loadAll();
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
    <div style={styles.container}>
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
      <div style={styles.tabsRow}>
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
        <div style={styles.tableCard}>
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
                            ...(u.role === "admin"
                              ? styles.roleBadgeAdmin
                              : u.role === "manager"
                              ? styles.roleBadgeManager
                              : styles.roleBadgeCashier),
                          }}
                        >
                          {u.role.toUpperCase()}
                        </span>
                      </td>

                      <td style={styles.td}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <StoreIcon size={14} color="#60a5fa" />
                          <span>{u.store_name || "Main Flagship Store"}</span>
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
                          onClick={() => handleToggleUserActive(u)}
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
              <div style={{ fontWeight: 700, fontSize: 14, color: "#f8fafc", marginBottom: 8 }}>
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

          <div style={styles.storesGrid}>
            {stores.map((s) => (
              <div key={s.id} style={styles.storeCard}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <div style={styles.storeIconWrap}>
                    <Building size={20} color="#3b82f6" />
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
          <div style={styles.rolesGrid}>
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
                  <ShieldCheck size={20} color="#60a5fa" />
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
  },
  topHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  },
  pageTitle: {
    fontSize: 22,
    fontWeight: 800,
    color: "#f8fafc",
  },
  pageSubtitle: {
    fontSize: 13,
    color: "#94a3b8",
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
    backgroundColor: "#2563eb",
    color: "#fff",
    padding: "9px 16px",
    borderRadius: 8,
    fontSize: 13,
    fontWeight: 600,
  },
  btnSecondary: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#161f30",
    border: "1px solid #28374f",
    color: "#e2e8f0",
    padding: "8px 14px",
    borderRadius: 8,
    fontSize: 13,
  },
  tabsRow: {
    display: "flex",
    gap: 8,
    borderBottom: "1px solid #1e293b",
    paddingBottom: 8,
  },
  tabBtn: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "8px 14px",
    borderRadius: 8,
    background: "transparent",
    color: "#94a3b8",
    fontSize: 13,
    fontWeight: 500,
  },
  tabBtnActive: {
    backgroundColor: "#162238",
    color: "#60a5fa",
    fontWeight: 600,
  },
  tableCard: {
    backgroundColor: "#141c2c",
    border: "1px solid #1e293b",
    borderRadius: 12,
    overflow: "hidden",
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    fontSize: 13,
  },
  tableHeadRow: {
    backgroundColor: "#162032",
    borderBottom: "1px solid #1e293b",
  },
  th: {
    textAlign: "left",
    padding: "12px 16px",
    color: "#94a3b8",
    fontSize: 12,
    fontWeight: 700,
  },
  tableRow: {
    borderBottom: "1px solid #192336",
  },
  td: {
    padding: "12px 16px",
    color: "#cbd5e1",
  },
  userName: {
    fontWeight: 600,
    color: "#f8fafc",
  },
  userJoined: {
    fontSize: 11,
    color: "#64748b",
  },
  userEmail: {
    color: "#94a3b8",
    fontFamily: "'JetBrains Mono', monospace",
    fontSize: 12,
  },
  roleBadge: {
    display: "inline-block",
    padding: "3px 8px",
    borderRadius: 6,
    fontSize: 11,
    fontWeight: 700,
    letterSpacing: "0.04em",
  },
  roleBadgeAdmin: {
    backgroundColor: "rgba(59, 130, 246, 0.15)",
    color: "#60a5fa",
  },
  roleBadgeManager: {
    backgroundColor: "rgba(16, 185, 129, 0.15)",
    color: "#34d399",
  },
  roleBadgeCashier: {
    backgroundColor: "rgba(245, 158, 11, 0.15)",
    color: "#fbbf24",
  },
  statusActive: {
    display: "inline-flex",
    alignItems: "center",
    gap: 4,
    color: "#34d399",
    fontSize: 12,
    fontWeight: 600,
  },
  statusDisabled: {
    display: "inline-flex",
    alignItems: "center",
    gap: 4,
    color: "#f87171",
    fontSize: 12,
    fontWeight: 600,
  },
  toggleBtn: {
    padding: "5px 10px",
    borderRadius: 6,
    fontSize: 12,
    fontWeight: 500,
  },
  toggleBtnDisable: {
    background: "rgba(239, 68, 68, 0.12)",
    color: "#f87171",
    border: "1px solid rgba(239, 68, 68, 0.25)",
  },
  toggleBtnEnable: {
    background: "rgba(16, 185, 129, 0.12)",
    color: "#34d399",
    border: "1px solid rgba(16, 185, 129, 0.25)",
  },
  tabContent: {
    display: "flex",
    flexDirection: "column",
    gap: 16,
  },
  inlineFormCard: {
    backgroundColor: "#141c2c",
    border: "1px solid #1e293b",
    borderRadius: 12,
    padding: 16,
  },
  fieldLabel: {
    display: "block",
    fontSize: 12,
    fontWeight: 600,
    color: "#cbd5e1",
    marginBottom: 4,
  },
  input: {
    backgroundColor: "#0b0f17",
    border: "1px solid #28374f",
    borderRadius: 8,
    padding: "9px 12px",
    color: "#f8fafc",
    fontSize: 13,
    outline: "none",
    width: "100%",
    boxSizing: "border-box",
  },
  errorText: {
    color: "#f87171",
    fontSize: 12,
    marginTop: 8,
  },
  storesGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))",
    gap: 16,
  },
  storeCard: {
    backgroundColor: "#141c2c",
    border: "1px solid #1e293b",
    borderRadius: 12,
    padding: 18,
    display: "flex",
    flexDirection: "column",
    justifyContent: "space-between",
    gap: 16,
  },
  storeIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: "#162032",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  storeCardTitle: {
    fontSize: 15,
    fontWeight: 700,
    color: "#f8fafc",
  },
  storeCardLocation: {
    fontSize: 12,
    color: "#94a3b8",
  },
  storeCardMeta: {
    fontSize: 12,
    color: "#64748b",
    borderTop: "1px solid #1e293b",
    paddingTop: 8,
  },
  rolesGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))",
    gap: 16,
  },
  roleCard: {
    backgroundColor: "#141c2c",
    border: "1px solid #1e293b",
    borderRadius: 12,
    padding: 20,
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
    fontSize: 16,
    fontWeight: 700,
    color: "#f8fafc",
  },
  roleCardDesc: {
    fontSize: 12.5,
    color: "#94a3b8",
    lineHeight: 1.4,
  },
  permList: {
    display: "flex",
    flexDirection: "column",
    gap: 6,
    borderTop: "1px solid #1e293b",
    paddingTop: 10,
  },
  permItem: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    fontSize: 12,
    color: "#cbd5e1",
  },
  loadingWrap: {
    padding: 40,
    textAlign: "center",
    color: "#94a3b8",
  },
  emptyWrap: {
    padding: 40,
    textAlign: "center",
    color: "#64748b",
  },
};
