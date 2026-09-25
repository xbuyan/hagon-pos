import React, { useState, useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuthStore } from "@/store/authStore";
import { DataService } from "@/api/dataService";
import { Role, Store } from "@/types";
import {
  ShoppingCart,
  LayoutDashboard,
  Receipt,
  Boxes,
  Users,
  Truck,
  BarChart3,
  LogOut,
  Store as StoreIcon,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  ChevronDown,
} from "lucide-react";

interface Props {
  children: React.ReactNode;
}

export default function Navigation({ children }: Props) {
  const location = useLocation();
  const { user, logout, switchUser } = useAuthStore();
  const [stores, setStores] = useState<Store[]>([]);
  const [currentStore, setCurrentStore] = useState<Store | null>(null);
  const [apiOnline, setApiOnline] = useState<boolean | null>(null);
  const [showRoleMenu, setShowRoleMenu] = useState(false);
  const [showStoreMenu, setShowStoreMenu] = useState(false);

  useEffect(() => {
    async function init() {
      const isHealthy = await DataService.checkHealth();
      setApiOnline(isHealthy);
      const storeList = await DataService.getStores();
      setStores(storeList);
      if (storeList.length > 0) {
        const found = storeList.find((s) => s.id === user?.store_id) || storeList[0];
        setCurrentStore(found);
      }
    }
    init();
  }, [user?.store_id]);

  const navItems = [
    {
      path: "/",
      label: "POS Till",
      icon: ShoppingCart,
      allowedRoles: ["admin", "manager", "cashier"],
      badge: "Till Mode",
    },
    {
      path: "/dashboard",
      label: "Dashboard",
      icon: LayoutDashboard,
      allowedRoles: ["admin", "manager"],
    },
    {
      path: "/invoices",
      label: "Invoices & Sales",
      icon: Receipt,
      allowedRoles: ["admin", "manager", "cashier"],
    },
    {
      path: "/stock",
      label: "Stock Monitoring",
      icon: Boxes,
      allowedRoles: ["admin", "manager", "storekeeper"],
    },
    {
      path: "/managers",
      label: "Managers & Staff",
      icon: Users,
      allowedRoles: ["admin"],
    },
    {
      path: "/procurement",
      label: "Procurement & LPO",
      icon: Truck,
      allowedRoles: ["admin", "manager", "procurement"],
    },
    {
      path: "/reports",
      label: "Reports & Analytics",
      icon: BarChart3,
      allowedRoles: ["admin", "manager"],
    },
  ];

  const userRole = (user?.role || "cashier") as Role;
  const filteredNav = navItems.filter((item) =>
    item.allowedRoles.includes(userRole)
  );

  return (
    <div style={styles.shell}>
      {/* Top Header */}
      <header style={styles.topbar} className="no-print">
        <div style={styles.brandGroup}>
          <div style={styles.logoBadge}>
            <ShoppingCart size={20} color="#fff" />
          </div>
          <div>
            <div style={styles.brandTitle}>HAGON POS</div>
            <div style={styles.brandSubtitle}>Unified Point of Sale &amp; ERP</div>
          </div>
        </div>

        {/* Center: Branch Selector & API status */}
        <div style={styles.centerGroup}>
          <div style={styles.storeBadgeWrap}>
            <button
              style={styles.dropdownTrigger}
              onClick={() => setShowStoreMenu(!showStoreMenu)}
            >
              <StoreIcon size={14} color="#60a5fa" />
              <span>{currentStore ? currentStore.name : "Main Store"}</span>
              <ChevronDown size={14} color="#94a3b8" />
            </button>
            {showStoreMenu && (
              <div style={styles.dropdownMenu}>
                <div style={styles.dropdownHeader}>Select Store Branch</div>
                {stores.map((s) => (
                  <button
                    key={s.id}
                    style={{
                      ...styles.dropdownItem,
                      ...(s.id === currentStore?.id ? styles.dropdownItemActive : {}),
                    }}
                    onClick={() => {
                      setCurrentStore(s);
                      setShowStoreMenu(false);
                    }}
                  >
                    <span>{s.name}</span>
                    <span style={styles.dropdownItemSub}>{s.location}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Connection status indicator */}
          <div
            style={{
              ...styles.statusTag,
              ...(apiOnline ? styles.statusOnline : styles.statusDemo),
            }}
            title={apiOnline ? "Connected to Go Backend API" : "Running in Local Standalone/Demo Mode"}
          >
            {apiOnline ? (
              <>
                <CheckCircle2 size={12} color="#10b981" />
                <span>Backend Live</span>
              </>
            ) : (
              <>
                <AlertCircle size={12} color="#f59e0b" />
                <span>Standalone Demo Mode</span>
              </>
            )}
          </div>
        </div>

        {/* Right side: User profile & quick role switch */}
        <div style={styles.userProfileGroup}>
          <div style={styles.rolePickerWrap}>
            <button
              style={styles.roleBadgeBtn}
              onClick={() => setShowRoleMenu(!showRoleMenu)}
              title="Click to quickly switch role for testing"
            >
              <ShieldCheck size={13} color="#3b82f6" />
              <span style={styles.roleText}>{userRole.toUpperCase()}</span>
              <ChevronDown size={12} color="#94a3b8" />
            </button>
            {showRoleMenu && (
              <div style={{ ...styles.dropdownMenu, right: 0 }}>
                <div style={styles.dropdownHeader}>Switch Testing Role</div>
                {(["admin", "manager", "cashier", "procurement"] as Role[]).map((r) => (
                  <button
                    key={r}
                    style={{
                      ...styles.dropdownItem,
                      ...(r === userRole ? styles.dropdownItemActive : {}),
                    }}
                    onClick={() => {
                      switchUser(r);
                      setShowRoleMenu(false);
                    }}
                  >
                    <span style={{ textTransform: "capitalize", fontWeight: 600 }}>{r}</span>
                    <span style={styles.dropdownItemSub}>
                      {r === "admin"
                        ? "Full admin access"
                        : r === "manager"
                        ? "Sales, stock & reports"
                        : r === "cashier"
                        ? "Cashier till only"
                        : "Procurement & LPO"}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div style={styles.userInfo}>
            <span style={styles.userName}>{user?.name || "Cashier"}</span>
            <span style={styles.userEmail}>{user?.email || "pos@hagon.local"}</span>
          </div>

          <button style={styles.logoutBtn} onClick={logout} title="Sign Out">
            <LogOut size={16} />
          </button>
        </div>
      </header>

      {/* Main Body with Sidebar Navigation */}
      <div style={styles.mainLayout}>
        <aside style={styles.sidebar} className="no-print">
          <nav style={styles.navMenu}>
            {filteredNav.map((item) => {
              const Icon = item.icon;
              const isActive =
                item.path === "/"
                  ? location.pathname === "/"
                  : location.pathname.startsWith(item.path);

              return (
                <Link
                  key={item.path}
                  to={item.path}
                  style={{
                    ...styles.navLink,
                    ...(isActive ? styles.navLinkActive : {}),
                  }}
                >
                  <Icon
                    size={18}
                    color={isActive ? "#3b82f6" : "#94a3b8"}
                    style={styles.navIcon}
                  />
                  <span style={styles.navLabel}>{item.label}</span>
                  {item.badge && (
                    <span style={styles.navItemBadge}>{item.badge}</span>
                  )}
                </Link>
              );
            })}
          </nav>

          <div style={styles.sidebarFooter}>
            <div style={styles.quickStatCard}>
              <div style={styles.quickStatLabel}>Active Terminal</div>
              <div style={styles.quickStatValue}>POS-01 • ONLINE</div>
            </div>
          </div>
        </aside>

        {/* Content Area */}
        <main style={styles.contentArea}>{children}</main>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  shell: {
    display: "flex",
    flexDirection: "column",
    minHeight: "100vh",
    backgroundColor: "#0b0f17",
    color: "#f1f5f9",
  },
  topbar: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "12px 24px",
    backgroundColor: "#0e1420",
    borderBottom: "1px solid #1e293b",
    position: "sticky",
    top: 0,
    zIndex: 100,
  },
  brandGroup: {
    display: "flex",
    alignItems: "center",
    gap: 12,
  },
  logoBadge: {
    width: 38,
    height: 38,
    borderRadius: 10,
    background: "linear-gradient(135deg, #2563eb, #1d4ed8)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    boxShadow: "0 4px 12px rgba(37, 99, 235, 0.4)",
  },
  brandTitle: {
    fontFamily: "'JetBrains Mono', monospace",
    fontSize: 16,
    fontWeight: 800,
    letterSpacing: "0.08em",
    color: "#ffffff",
  },
  brandSubtitle: {
    fontSize: 11,
    color: "#64748b",
  },
  centerGroup: {
    display: "flex",
    alignItems: "center",
    gap: 16,
  },
  storeBadgeWrap: {
    position: "relative",
  },
  dropdownTrigger: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    background: "#161f30",
    border: "1px solid #233148",
    color: "#e2e8f0",
    padding: "6px 12px",
    borderRadius: 8,
    fontSize: 13,
    fontWeight: 500,
  },
  dropdownMenu: {
    position: "absolute",
    top: "calc(100% + 6px)",
    left: 0,
    minWidth: 220,
    backgroundColor: "#141c2c",
    border: "1px solid #28374f",
    borderRadius: 10,
    padding: 6,
    boxShadow: "0 12px 24px rgba(0, 0, 0, 0.5)",
    zIndex: 1000,
  },
  dropdownHeader: {
    fontSize: 11,
    fontWeight: 700,
    color: "#64748b",
    textTransform: "uppercase",
    letterSpacing: "0.05em",
    padding: "6px 10px",
  },
  dropdownItem: {
    width: "100%",
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-start",
    padding: "8px 10px",
    borderRadius: 6,
    background: "transparent",
    color: "#e2e8f0",
    fontSize: 13,
    textAlign: "left",
  },
  dropdownItemActive: {
    backgroundColor: "#1e2c44",
    color: "#60a5fa",
  },
  dropdownItemSub: {
    fontSize: 11,
    color: "#64748b",
    marginTop: 2,
  },
  statusTag: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    fontSize: 12,
    fontWeight: 600,
    padding: "4px 10px",
    borderRadius: 20,
    border: "1px solid transparent",
  },
  statusOnline: {
    backgroundColor: "rgba(16, 185, 129, 0.12)",
    color: "#34d399",
    borderColor: "rgba(16, 185, 129, 0.25)",
  },
  statusDemo: {
    backgroundColor: "rgba(245, 158, 11, 0.12)",
    color: "#fbbf24",
    borderColor: "rgba(245, 158, 11, 0.25)",
  },
  userProfileGroup: {
    display: "flex",
    alignItems: "center",
    gap: 14,
  },
  rolePickerWrap: {
    position: "relative",
  },
  roleBadgeBtn: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    background: "rgba(59, 130, 246, 0.15)",
    border: "1px solid rgba(59, 130, 246, 0.3)",
    padding: "4px 10px",
    borderRadius: 6,
    cursor: "pointer",
  },
  roleText: {
    fontSize: 11,
    fontWeight: 700,
    color: "#60a5fa",
    letterSpacing: "0.04em",
  },
  userInfo: {
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-end",
  },
  userName: {
    fontSize: 13,
    fontWeight: 600,
    color: "#f8fafc",
  },
  userEmail: {
    fontSize: 11,
    color: "#64748b",
  },
  logoutBtn: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    width: 36,
    height: 36,
    borderRadius: 8,
    background: "#161f30",
    border: "1px solid #233148",
    color: "#94a3b8",
  },
  mainLayout: {
    display: "flex",
    flex: 1,
  },
  sidebar: {
    width: 240,
    backgroundColor: "#0e1420",
    borderRight: "1px solid #1e293b",
    display: "flex",
    flexDirection: "column",
    justifyContent: "space-between",
    padding: "16px 12px",
    flexShrink: 0,
  },
  navMenu: {
    display: "flex",
    flexDirection: "column",
    gap: 4,
  },
  navLink: {
    display: "flex",
    alignItems: "center",
    padding: "10px 14px",
    borderRadius: 8,
    color: "#94a3b8",
    textDecoration: "none",
    fontSize: 13.5,
    fontWeight: 500,
    transition: "all 0.15s ease",
    position: "relative",
  },
  navLinkActive: {
    backgroundColor: "#162238",
    color: "#ffffff",
    fontWeight: 600,
    borderLeft: "3px solid #3b82f6",
  },
  navIcon: {
    marginRight: 10,
    flexShrink: 0,
  },
  navLabel: {
    flex: 1,
  },
  navItemBadge: {
    fontSize: 10,
    fontWeight: 700,
    textTransform: "uppercase",
    background: "#10b981",
    color: "#fff",
    padding: "2px 6px",
    borderRadius: 10,
    letterSpacing: "0.02em",
  },
  sidebarFooter: {
    paddingTop: 16,
    borderTop: "1px solid #1e293b",
  },
  quickStatCard: {
    background: "#141c2c",
    padding: "10px 12px",
    borderRadius: 8,
    border: "1px solid #1e293b",
  },
  quickStatLabel: {
    fontSize: 10,
    color: "#64748b",
    textTransform: "uppercase",
    letterSpacing: "0.04em",
  },
  quickStatValue: {
    fontSize: 12,
    fontWeight: 700,
    color: "#34d399",
    marginTop: 2,
    fontFamily: "'JetBrains Mono', monospace",
  },
  contentArea: {
    flex: 1,
    backgroundColor: "#0b0f17",
    overflowY: "auto",
    height: "calc(100vh - 63px)",
  },
};
