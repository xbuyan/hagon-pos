import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  ArrowDownLeft,
  BarChart3,
  Boxes,
  ChevronDown,
  ChevronRight,
  CircleDollarSign,
  ClipboardCheck,
  LayoutDashboard,
  Receipt,
  Scale,
  ShieldAlert,
  ShoppingCart,
  UserCheck,
  Users,
  type LucideIcon,
} from "lucide-react";
import { erpModules } from "@/erp/modules";
import { ROUTE_ALLOWED_ROLES } from "@/auth/roleAccess";
import { useAuthStore } from "@/store/authStore";

interface Props {
  offlinePendingCount: number;
}

interface NavigationItem {
  path: string;
  label: string;
  icon: LucideIcon;
  allowedRoles: string[];
  badge?: string;
}

export default function Sidebar({ offlinePendingCount }: Props) {
  const location = useLocation();
  const user = useAuthStore((state) => state.user);
  const [erpOpen, setErpOpen] = useState(location.pathname.startsWith("/erp"));
  const userRole = user?.role;

  useEffect(() => {
    if (location.pathname.startsWith("/erp")) setErpOpen(true);
  }, [location.pathname]);

  const navItems: NavigationItem[] = [
    { path: "/pos", label: "POS Till", icon: ShoppingCart, allowedRoles: ROUTE_ALLOWED_ROLES["/pos"], badge: "LIVE TILL" },
    { path: "/dashboard", label: "Dashboard", icon: LayoutDashboard, allowedRoles: ROUTE_ALLOWED_ROLES["/dashboard"] },
    { path: "/invoices", label: "Sales & Invoicing", icon: Receipt, allowedRoles: ROUTE_ALLOWED_ROLES["/invoices"] },
    { path: "/stock", label: "Stock Monitoring", icon: Boxes, allowedRoles: ROUTE_ALLOWED_ROLES["/stock"] },
    { path: "/erp/quality", label: "Quality Inspections", icon: ClipboardCheck, allowedRoles: ["admin", "manager", "storekeeper", "accountant", "procurement", "quality_control_officer"] },
    { path: "/grn", label: "GRN Inbound", icon: ArrowDownLeft, allowedRoles: ROUTE_ALLOWED_ROLES["/grn"], badge: "OFFLINE" },
    { path: "/register", label: "Cash Register", icon: CircleDollarSign, allowedRoles: ROUTE_ALLOWED_ROLES["/register"] },
    { path: "/customers", label: "Customers & CRM", icon: UserCheck, allowedRoles: ROUTE_ALLOWED_ROLES["/customers"] },
    { path: "/reconciliation", label: "Reconciliation & Sync", icon: Scale, allowedRoles: ROUTE_ALLOWED_ROLES["/reconciliation"], badge: offlinePendingCount > 0 ? `${offlinePendingCount} PENDING` : undefined },
    { path: "/reports", label: "Reports & Financials", icon: BarChart3, allowedRoles: ROUTE_ALLOWED_ROLES["/reports"] },
    { path: "/fraud-anomalies", label: "Fraud & Anomalies", icon: ShieldAlert, allowedRoles: ROUTE_ALLOWED_ROLES["/fraud-anomalies"] },
    { path: "/managers", label: "Staff & RBAC Admin", icon: Users, allowedRoles: ROUTE_ALLOWED_ROLES["/managers"] },
  ];

  const filteredNav = navItems.filter((item) => userRole && item.allowedRoles.includes(userRole));
  const visibleERPModules = erpModules.filter((module) => module.key !== "quality" && userRole && module.roles.includes(userRole));

  return (
    <aside style={styles.sidebar} className="no-print app-sidebar">
      <nav style={styles.navMenu}>
        {filteredNav.slice(0, 2).map((item) => <NavigationLink key={item.path} item={item} pathname={location.pathname} />)}
        {visibleERPModules.length > 0 && <div>
          <button
            type="button"
            className="sidebar-link"
            aria-current={location.pathname.startsWith("/erp") ? "page" : undefined}
            style={{ ...styles.navLink, ...styles.erpButton, ...(location.pathname.startsWith("/erp") ? styles.navLinkActive : {}) }}
            aria-expanded={erpOpen}
            onClick={() => setErpOpen((open) => !open)}
          >
            <Boxes size={17} color={location.pathname.startsWith("/erp") ? "#ef4444" : "#a1a1aa"} style={styles.navIcon} />
            <span style={styles.navLabel}>ERP</span>
            {erpOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
          </button>
          {erpOpen && <div style={styles.erpSubmenu}>
            {visibleERPModules.map((module) => {
              const Icon = module.icon;
              const path = `/erp/${module.key}`;
              const isActive = location.pathname === path;
              return <Link key={module.key} to={path} title={module.description} className="sidebar-erp-link" aria-current={isActive ? "page" : undefined} style={{ ...styles.erpLink, ...(isActive ? styles.erpLinkActive : {}) }}>
                <Icon size={14} color={isActive ? "#ef4444" : "#71717a"} />
                <span>{module.label}</span>
              </Link>;
            })}
          </div>}
        </div>}
        {filteredNav.slice(2).map((item) => <NavigationLink key={item.path} item={item} pathname={location.pathname} />)}
      </nav>

      <div style={styles.sidebarFooter}>
        <div style={styles.quickStatCard}>
          <div style={styles.quickStatLabel}>SESSION</div>
          <div style={styles.quickStatValue}>{user?.name || "Signed out"}</div>
          <div style={styles.quickStatSub}>{user?.store_name || "Store not assigned"}</div>
        </div>
      </div>
    </aside>
  );
}

function NavigationLink({ item, pathname }: { item: NavigationItem; pathname: string }) {
  const Icon = item.icon;
  const isActive = pathname === item.path || (item.path !== "/pos" && pathname.startsWith(item.path));
  return <Link to={item.path} className="sidebar-link" aria-current={isActive ? "page" : undefined} style={{ ...styles.navLink, ...(isActive ? styles.navLinkActive : {}) }}>
    <Icon size={17} color={isActive ? "#ef4444" : "#a1a1aa"} style={styles.navIcon} />
    <span style={styles.navLabel}>{item.label}</span>
    {item.badge && <span style={{ ...styles.navItemBadge, background: item.badge.includes("PENDING") ? "#ef4444" : item.badge === "LIVE TILL" ? "#22c55e" : "#3f3f46" }}>{item.badge}</span>}
  </Link>;
}

const styles: Record<string, React.CSSProperties> = {
  sidebar: {
    width: 230,
    height: "calc(100vh - 58px)",
    backgroundColor: "var(--hagon-surface-0)",
    borderRight: "1px solid var(--hagon-border)",
    display: "flex",
    flexDirection: "column",
    justifyContent: "space-between",
    padding: "12px 8px",
    flexShrink: 0,
    overflow: "hidden",
    color: "var(--hagon-text-main)",
  },
  navMenu: { display: "flex", flexDirection: "column", gap: 3, minHeight: 0, flex: 1, overflowY: "auto" },
  navLink: { display: "flex", alignItems: "center", padding: "9px 12px", borderRadius: 6, color: "var(--hagon-text-muted)", textDecoration: "none", fontSize: 13, fontWeight: 600, transition: "all 0.15s ease", position: "relative" },
  navLinkActive: { backgroundColor: "var(--hagon-surface-1)", color: "var(--hagon-text-pure)", fontWeight: 700, borderLeft: "3px solid var(--hagon-red)", boxShadow: "inset 3px 0 0 var(--hagon-red)" },
  navIcon: { marginRight: 10, flexShrink: 0 },
  navLabel: { flex: 1 },
  erpButton: { width: "100%", border: 0, background: "transparent", textAlign: "left", cursor: "pointer", fontFamily: "inherit", color: "var(--hagon-text-main)" },
  erpSubmenu: { display: "flex", flexDirection: "column", gap: 2, margin: "2px 0 6px 18px", paddingLeft: 9, borderLeft: "1px solid var(--hagon-border)" },
  erpLink: { display: "flex", alignItems: "center", gap: 9, minHeight: 32, padding: "6px 8px", borderRadius: 5, color: "var(--hagon-text-muted)", textDecoration: "none", fontSize: 11.5, fontWeight: 600 },
  erpLinkActive: { background: "var(--hagon-surface-2)", color: "var(--hagon-text-pure)" },
  navItemBadge: { fontSize: 9, fontWeight: 800, textTransform: "uppercase", color: "#fff", padding: "2px 5px", borderRadius: 4, letterSpacing: "0.04em", fontFamily: "'JetBrains Mono', monospace" },
  sidebarFooter: { paddingTop: 12, borderTop: "1px solid var(--hagon-border)" },
  quickStatCard: { background: "var(--hagon-surface-1)", padding: 10, borderRadius: 6, border: "1px solid var(--hagon-border)" },
  quickStatLabel: { fontSize: 9.5, color: "var(--hagon-text-muted)", textTransform: "uppercase", letterSpacing: "0.06em", fontWeight: 700 },
  quickStatValue: { fontSize: 11.5, fontWeight: 800, color: "var(--hagon-text-main)", marginTop: 2, fontFamily: "'JetBrains Mono', monospace" },
  quickStatSub: { fontSize: 9, color: "var(--hagon-text-muted)", marginTop: 4, fontWeight: 700, fontFamily: "'JetBrains Mono', monospace" },
};
