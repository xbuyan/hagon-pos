import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  Activity, ArrowDownToLine, BarChart3, Boxes, ChevronDown, ChevronLeft,
  ClipboardCheck, Flame, LayoutDashboard, Package,
  ReceiptText, ShieldAlert, ShoppingCart, Store, Truck, Users,
  UserRound, Wallet, X, type LucideIcon,
} from "lucide-react";
import { erpModules } from "@/erp/modules";
import { ROUTE_ALLOWED_ROLES } from "@/auth/roleAccess";
import { useAuthStore } from "@/store/authStore";

interface Props { offlinePendingCount: number; }
interface Item { path: string; label: string; icon: LucideIcon; roles: string[]; badge?: string; }

export default function Sidebar({ offlinePendingCount }: Props) {
  const location = useLocation();
  const user = useAuthStore((state) => state.user);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [erpOpen, setErpOpen] = useState(location.pathname.startsWith("/erp"));
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    Workspace: true,
  });
  const role = user?.role;

  const sections: { title: string; items: Item[] }[] = [
    { title: "Workspace", items: [
      { path: "/dashboard", label: "Overview", icon: LayoutDashboard, roles: ROUTE_ALLOWED_ROLES["/dashboard"] },
      { path: "/pos", label: "Point of sale", icon: ShoppingCart, roles: ROUTE_ALLOWED_ROLES["/pos"], badge: "Till" },
    ] },
    { title: "Sales", items: [
      { path: "/invoices", label: "Sales & invoices", icon: ReceiptText, roles: ROUTE_ALLOWED_ROLES["/invoices"] },
      { path: "/customers", label: "Customers", icon: Users, roles: ROUTE_ALLOWED_ROLES["/customers"] },
    ] },
    { title: "Stock & operations", items: [
      { path: "/stock", label: "Inventory", icon: Package, roles: ROUTE_ALLOWED_ROLES["/stock"] },
      { path: "/grn", label: "Goods received", icon: ArrowDownToLine, roles: ROUTE_ALLOWED_ROLES["/grn"] },
      { path: "/erp/quality", label: "Quality inspections", icon: ClipboardCheck, roles: ["admin", "manager", "storekeeper", "accountant", "procurement", "quality_control_officer"] },
      { path: "/procurement", label: "Procurement", icon: Truck, roles: ROUTE_ALLOWED_ROLES["/procurement"] },
      { path: "/register", label: "Cash register", icon: Wallet, roles: ROUTE_ALLOWED_ROLES["/register"] },
      { path: "/reconciliation", label: "Reconciliation", icon: Activity, roles: ROUTE_ALLOWED_ROLES["/reconciliation"], badge: offlinePendingCount ? `${offlinePendingCount}` : undefined },
    ] },
    { title: "Insights & control", items: [
      { path: "/reports", label: "Reports", icon: BarChart3, roles: ROUTE_ALLOWED_ROLES["/reports"] },
      { path: "/fraud-anomalies", label: "Fraud & anomalies", icon: ShieldAlert, roles: ROUTE_ALLOWED_ROLES["/fraud-anomalies"] },
      { path: "/managers", label: "Staff & access", icon: UserRound, roles: ROUTE_ALLOWED_ROLES["/managers"] },
    ] },
  ];

  useEffect(() => {
    const activeSection = sections.find((section) =>
      section.items.some((item) =>
        location.pathname === item.path ||
        (item.path !== "/pos" &&
          item.path !== "/dashboard" &&
          location.pathname.startsWith(item.path))
      )
    );

    if (activeSection) {
      setOpenSections((current) => ({
        ...current,
        [activeSection.title]: true,
      }));
    }

    if (location.pathname.startsWith("/erp")) {
      setErpOpen(true);
    }

    setMobileOpen(false);
  }, [location.pathname]);

  const toggleSection = (title: string) => {
    setOpenSections((current) => ({
      ...current,
      [title]: !current[title],
    }));
  };

  const modules = erpModules.filter((m) => m.key !== "quality" && role && m.roles.includes(role));
  const isActive = (path: string) => location.pathname === path || (path !== "/pos" && path !== "/dashboard" && location.pathname.startsWith(path));

  return <>
    <button className="mobile-nav-trigger" onClick={() => setMobileOpen(true)} aria-label="Open navigation"><Store size={19} /></button>
    {mobileOpen && <button className="nav-scrim" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />}
    <aside className={`hagon-sidebar ${collapsed ? "is-collapsed" : ""} ${mobileOpen ? "is-mobile-open" : ""}`}>
      <div className="sidebar-brand">
        <div className="brand-mark"><Flame size={20} strokeWidth={2.5} /></div>
        {!collapsed && <div className="brand-copy"><strong>HAGON</strong><span>BUSINESS SYSTEMS</span></div>}
        <button className="sidebar-collapse" onClick={() => setCollapsed((v) => !v)} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}><ChevronLeft size={16} /></button>
        <button className="sidebar-mobile-close" onClick={() => setMobileOpen(false)} aria-label="Close navigation"><X size={18} /></button>
      </div>
      <div className="sidebar-store"><div className="store-avatar"><Store size={15} /></div>{!collapsed && <div><span>ACTIVE LOCATION</span><strong>{user?.store_name || "Store not assigned"}</strong></div>}</div>
      <nav className="sidebar-navigation" aria-label="Main navigation">
        {sections.map((section) => {
          const visible = section.items.filter((item) => role && item.roles.includes(role));
          if (!visible.length) return null;

          const isOpen = Boolean(openSections[section.title]);

          return (
            <section className="nav-section" key={section.title}>
              <button
                type="button"
                className="nav-section-title nav-section-toggle"
                onClick={() => toggleSection(section.title)}
                aria-expanded={isOpen}
                title={collapsed ? section.title : undefined}
              >
                {!collapsed && <span>{section.title}</span>}
                <ChevronDown
                  size={12}
                  className={isOpen ? "chevron-open" : ""}
                />
              </button>

              {isOpen && visible.map((item) => {
                const Icon = item.icon;
                const active = isActive(item.path);

                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    title={collapsed ? item.label : undefined}
                    className={`nav-item ${active ? "active" : ""}`}
                    aria-current={active ? "page" : undefined}
                  >
                    <Icon size={17} />
                    <span className="nav-item-label">{item.label}</span>
                    {item.badge && !collapsed && (
                      <span className="nav-item-badge">{item.badge}</span>
                    )}
                  </Link>
                );
              })}
            </section>
          );
        })}
        {modules.length > 0 && <section className="nav-section">
          {!collapsed && (
            <button
              type="button"
              className="nav-section-title nav-section-toggle"
              onClick={() => setErpOpen((v) => !v)}
              aria-expanded={erpOpen}
            >
              <span>Business modules</span>
              <ChevronDown size={12} className={erpOpen ? "chevron-open" : ""} />
            </button>
          )}
          <button
            type="button"
            className={`nav-item nav-module-toggle ${location.pathname.startsWith("/erp") ? "active" : ""}`}
            onClick={() => {
              if (collapsed) {
                setCollapsed(false);
                setErpOpen(true);
              } else {
                setErpOpen((v) => !v);
              }
            }}
            aria-expanded={erpOpen}
            title={collapsed ? "Business modules — expand sidebar" : undefined}
          >
            <Boxes size={17} />
            <span className="nav-item-label">ERP modules</span>
            {!collapsed && (
              <ChevronDown size={14} className={erpOpen ? "chevron-open" : ""} />
            )}
          </button>
          {erpOpen && <div className="nav-submenu">{modules.map((m) => { const Icon = m.icon; const active = location.pathname === `/erp/${m.key}`; return <Link key={m.key} to={`/erp/${m.key}`} className={`nav-subitem ${active ? "active" : ""}`} title={collapsed ? m.label : m.description}><Icon size={14} /><span>{m.label}</span></Link>; })}</div>}
        </section>}
      </nav>
      <div className="sidebar-bottom"><div className="sidebar-user-avatar">{(user?.name || "U").slice(0,1).toUpperCase()}</div>{!collapsed && <div className="sidebar-user-copy"><strong>{user?.name || "Signed out"}</strong><span>{user?.role?.replace(/_/g," ") || "User"}</span></div>}</div>
    </aside>
  </>;
}
