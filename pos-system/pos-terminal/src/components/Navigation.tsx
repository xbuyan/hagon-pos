import React, { useState, useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuthStore } from "@/store/authStore";
import { DataService } from "@/api/dataService";
import { OfflineEngine } from "@/api/offlineEngine";
import StockChangeNotifications from "./StockChangeNotifications";
import { ROUTE_ALLOWED_ROLES } from "@/auth/roleAccess";
import { useThemeStore } from "@/store/themeStore";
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
  ArrowDownLeft,
  CircleDollarSign,
  UserCheck,
  Scale,
  Wifi,
  WifiOff,
  Flame,
  Sun,
  Moon,
} from "lucide-react";

interface Props {
  children: React.ReactNode;
}

export default function Navigation({ children }: Props) {
  const location = useLocation();
  const { user, logout } = useAuthStore();
  const [apiOnline, setApiOnline] = useState<boolean | null>(null);
  const [offlinePendingCount, setOfflinePendingCount] = useState(0);
  const theme = useThemeStore((state) => state.theme);
  const toggleTheme = useThemeStore((state) => state.toggleTheme);

  useEffect(() => {
    async function init() {
      const isHealthy = await DataService.checkHealth();
      setApiOnline(isHealthy);
      setOfflinePendingCount(OfflineEngine.getPendingCount().total);
    }
    init();

    const interval = setInterval(() => {
      setOfflinePendingCount(OfflineEngine.getPendingCount().total);
      void DataService.checkHealth().then(setApiOnline);
    }, 10000);
    return () => clearInterval(interval);
  }, []);

  const navItems = [
    {
      path: "/pos",
      label: "POS Till",
      icon: ShoppingCart,
      allowedRoles: ROUTE_ALLOWED_ROLES["/pos"],
      badge: "LIVE TILL",
    },
    {
      path: "/dashboard",
      label: "Dashboard",
      icon: LayoutDashboard,
      allowedRoles: ROUTE_ALLOWED_ROLES["/dashboard"],
    },
    {
      path: "/invoices",
      label: "Sales & Invoicing",
      icon: Receipt,
      allowedRoles: ROUTE_ALLOWED_ROLES["/invoices"],
    },
    {
      path: "/stock",
      label: "Stock Monitoring",
      icon: Boxes,
      allowedRoles: ROUTE_ALLOWED_ROLES["/stock"],
    },
    {
      path: "/grn",
      label: "GRN Inbound",
      icon: ArrowDownLeft,
      allowedRoles: ROUTE_ALLOWED_ROLES["/grn"],
      badge: "OFFLINE",
    },
    {
      path: "/register",
      label: "Cash Register",
      icon: CircleDollarSign,
      allowedRoles: ROUTE_ALLOWED_ROLES["/register"],
    },
    {
      path: "/customers",
      label: "Customers & CRM",
      icon: UserCheck,
      allowedRoles: ROUTE_ALLOWED_ROLES["/customers"],
    },
    {
      path: "/reconciliation",
      label: "Reconciliation & Sync",
      icon: Scale,
      allowedRoles: ROUTE_ALLOWED_ROLES["/reconciliation"],
      badge: offlinePendingCount > 0 ? `${offlinePendingCount} PENDING` : undefined,
    },
    {
      path: "/procurement",
      label: "Procurement & LPO",
      icon: Truck,
      allowedRoles: ROUTE_ALLOWED_ROLES["/procurement"],
    },
    {
      path: "/reports",
      label: "Reports & Financials",
      icon: BarChart3,
      allowedRoles: ROUTE_ALLOWED_ROLES["/reports"],
    },
    {
      path: "/managers",
      label: "Staff & RBAC Admin",
      icon: Users,
      allowedRoles: ROUTE_ALLOWED_ROLES["/managers"],
    },
  ];

  const userRole = user?.role;
  const filteredNav = navItems.filter((item) =>
    userRole ? item.allowedRoles.includes(userRole) : false
  );

  return (
    <div style={styles.shell}>
      {/* Top Header - Authentic Hagon Industrial Theme */}
      <header style={styles.topbar} className="no-print">
        <div style={styles.brandGroup}>
          <div style={styles.logoBadge}>
            <Flame size={20} color="#ffffff" />
          </div>
          <div>
            <div style={styles.brandTitle}>
              HAGON <span style={{ color: "#ef4444" }}>POS</span>
            </div>
            <div style={styles.brandSubtitle}>POINT OF SALE</div>
          </div>
        </div>

        {/* Store and API status */}
        <div style={styles.centerGroup}>
          <div style={styles.storeBadgeWrap}>
            <StoreIcon size={14} color="#ef4444" />
            <span>{user?.store_name || "Store not assigned"}</span>
          </div>

          {/* Connection status indicator */}
          <div
            style={{
              ...styles.statusTag,
              ...(apiOnline ? styles.statusOnline : styles.statusOffline),
            }}
            title={apiOnline ? "Go API is responding" : "Go API is unreachable"}
          >
            {apiOnline ? (
              <>
                <Wifi size={13} color="#22c55e" />
                <span>API ONLINE</span>
              </>
            ) : (
              <>
                <WifiOff size={13} color="#ef4444" />
                <span>API OFFLINE</span>
              </>
            )}
          </div>

        </div>

        {/* Authenticated user profile */}
        <div style={styles.userProfileGroup}>
          <button
            type="button"
            style={styles.themeToggle}
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
            title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
          >
            {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
          </button>
          <div style={styles.roleBadge}>
            <ShieldCheck size={13} color="#ef4444" />
            <span style={styles.roleText}>{userRole?.toUpperCase() || "UNKNOWN"}</span>
          </div>

          <div style={styles.userInfo}>
            <span style={styles.userName}>{user?.name || "User"}</span>
            <span style={styles.userEmail}>{user?.email || ""}</span>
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
                location.pathname === item.path ||
                (item.path !== "/pos" && location.pathname.startsWith(item.path));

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
                    size={17}
                    color={isActive ? "#ef4444" : "#a1a1aa"}
                    style={styles.navIcon}
                  />
                  <span style={styles.navLabel}>{item.label}</span>
                  {item.badge && (
                    <span
                      style={{
                        ...styles.navItemBadge,
                        background: item.badge.includes("PENDING")
                          ? "#ef4444"
                          : item.badge === "LIVE TILL"
                          ? "#22c55e"
                          : "#3f3f46",
                      }}
                    >
                      {item.badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>

          <div style={styles.sidebarFooter}>
            <div style={styles.quickStatCard}>
              <div style={styles.quickStatLabel}>SESSION</div>
              <div style={styles.quickStatValue}>{user?.name || "Signed out"}</div>
              <div style={styles.quickStatSub}>{user?.store_name || "Store not assigned"}</div>
            </div>
          </div>
        </aside>

        {/* Content Area */}
        <main style={styles.contentArea}>{children}</main>
      </div>

      <StockChangeNotifications />
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  shell: {
    display: "flex",
    flexDirection: "column",
    minHeight: "100vh",
    backgroundColor: "#09090b",
    color: "#f4f4f5",
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
  },
  topbar: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "10px 20px",
    backgroundColor: "#121215",
    borderBottom: "1px solid #27272a",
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
    width: 36,
    height: 36,
    borderRadius: 8,
    background: "linear-gradient(135deg, #dc2626, #991b1b)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    boxShadow: "0 2px 10px rgba(220, 38, 38, 0.4)",
    border: "1px solid #ef4444",
  },
  brandTitle: {
    fontFamily: "'JetBrains Mono', monospace",
    fontSize: 15,
    fontWeight: 900,
    letterSpacing: "0.12em",
    color: "#f4f4f5",
  },
  brandSubtitle: {
    fontSize: 9.5,
    fontWeight: 700,
    letterSpacing: "0.08em",
    color: "#71717a",
  },
  centerGroup: {
    display: "flex",
    alignItems: "center",
    gap: 12,
  },
  storeBadgeWrap: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    background: "#18181b",
    border: "1px solid #27272a",
    color: "#f4f4f5",
    padding: "6px 12px",
    borderRadius: 6,
    fontSize: 12.5,
    fontWeight: 600,
    whiteSpace: "nowrap",
  },
  dropdownMenu: {
    position: "absolute",
    top: "calc(100% + 6px)",
    left: 0,
    minWidth: 230,
    backgroundColor: "#18181b",
    border: "1px solid #3f3f46",
    borderRadius: 8,
    padding: 6,
    boxShadow: "0 14px 30px rgba(0, 0, 0, 0.7)",
    zIndex: 1000,
  },
  dropdownHeader: {
    fontSize: 10,
    fontWeight: 800,
    color: "#71717a",
    textTransform: "uppercase",
    letterSpacing: "0.08em",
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
    color: "#e4e4e7",
    fontSize: 12.5,
    textAlign: "left",
    border: "none",
    cursor: "pointer",
  },
  dropdownItemActive: {
    backgroundColor: "rgba(220, 38, 38, 0.15)",
    color: "#ef4444",
  },
  dropdownItemSub: {
    fontSize: 10.5,
    color: "#71717a",
    marginTop: 2,
  },
  statusTag: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    fontSize: 11,
    fontWeight: 800,
    letterSpacing: "0.05em",
    padding: "5px 10px",
    borderRadius: 6,
    border: "1px solid transparent",
  },
  statusOnline: {
    backgroundColor: "rgba(34, 197, 94, 0.1)",
    color: "#4ade80",
    borderColor: "rgba(34, 197, 94, 0.25)",
  },
  statusOffline: {
    backgroundColor: "rgba(239, 68, 68, 0.12)",
    color: "#f87171",
    borderColor: "rgba(239, 68, 68, 0.3)",
  },
  userProfileGroup: {
    display: "flex",
    alignItems: "center",
    gap: 12,
  },
  roleBadge: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    background: "#18181b",
    border: "1px solid #27272a",
    padding: "5px 10px",
    borderRadius: 6,
  },
  themeToggle: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    width: 34,
    height: 34,
    borderRadius: 6,
    background: "#18181b",
    color: "#f4f4f5",
    border: "1px solid #27272a",
    cursor: "pointer",
  },
  roleText: {
    fontSize: 11,
    fontWeight: 800,
    color: "#ef4444",
    letterSpacing: "0.05em",
  },
  userInfo: {
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-end",
  },
  userName: {
    fontSize: 12.5,
    fontWeight: 700,
    color: "#f4f4f5",
  },
  userEmail: {
    fontSize: 10.5,
    color: "#71717a",
  },
  logoutBtn: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    width: 34,
    height: 34,
    borderRadius: 6,
    background: "#18181b",
    border: "1px solid #27272a",
    color: "#a1a1aa",
    cursor: "pointer",
  },
  mainLayout: {
    display: "flex",
    flex: 1,
  },
  sidebar: {
    width: 230,
    backgroundColor: "#121215",
    borderRight: "1px solid #27272a",
    display: "flex",
    flexDirection: "column",
    justifyContent: "space-between",
    padding: "12px 8px",
    flexShrink: 0,
  },
  navMenu: {
    display: "flex",
    flexDirection: "column",
    gap: 3,
  },
  navLink: {
    display: "flex",
    alignItems: "center",
    padding: "9px 12px",
    borderRadius: 6,
    color: "#a1a1aa",
    textDecoration: "none",
    fontSize: 13,
    fontWeight: 600,
    transition: "all 0.15s ease",
    position: "relative",
  },
  navLinkActive: {
    backgroundColor: "#18181b",
    color: "#ffffff",
    fontWeight: 700,
    borderLeft: "3px solid #dc2626",
    boxShadow: "inset 3px 0 0 #dc2626",
  },
  navIcon: {
    marginRight: 10,
    flexShrink: 0,
  },
  navLabel: {
    flex: 1,
  },
  navItemBadge: {
    fontSize: 9,
    fontWeight: 800,
    textTransform: "uppercase",
    color: "#fff",
    padding: "2px 5px",
    borderRadius: 4,
    letterSpacing: "0.04em",
    fontFamily: "'JetBrains Mono', monospace",
  },
  sidebarFooter: {
    paddingTop: 12,
    borderTop: "1px solid #27272a",
  },
  quickStatCard: {
    background: "#18181b",
    padding: "10px",
    borderRadius: 6,
    border: "1px solid #27272a",
  },
  quickStatLabel: {
    fontSize: 9.5,
    color: "#71717a",
    textTransform: "uppercase",
    letterSpacing: "0.06em",
    fontWeight: 700,
  },
  quickStatValue: {
    fontSize: 11.5,
    fontWeight: 800,
    color: "#f4f4f5",
    marginTop: 2,
    fontFamily: "'JetBrains Mono', monospace",
  },
  quickStatSub: {
    fontSize: 9,
    color: "#71717a",
    marginTop: 4,
    fontWeight: 700,
    fontFamily: "'JetBrains Mono', monospace",
  },
  contentArea: {
    flex: 1,
    backgroundColor: "#09090b",
    overflowY: "auto",
    height: "calc(100vh - 57px)",
  },
};
