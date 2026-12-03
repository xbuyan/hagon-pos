import { useMemo } from "react";
import { Link, useLocation } from "react-router-dom";
import { ChevronRight, LogOut, Moon, Sun, Wifi, WifiOff } from "lucide-react";
import NotificationsBell from "@/features/notifications/components/NotificationsBell";
import { useAuthStore } from "@/store/authStore";
import { useThemeStore } from "@/store/themeStore";
import { ROLE_HOME_PATH } from "@/auth/roleAccess";

interface Props { apiOnline: boolean | null; }
const routeNames: Record<string,string> = { dashboard:"Overview", pos:"Point of sale", invoices:"Sales & invoices", stock:"Inventory", grn:"Goods received", register:"Cash register", customers:"Customers", reconciliation:"Reconciliation", procurement:"Procurement", reports:"Reports", "fraud-anomalies":"Fraud & anomalies", managers:"Staff & access", erp:"Business modules" };
export default function TopBar({ apiOnline }: Props) {
  const { user, logout } = useAuthStore();
  const theme = useThemeStore((s) => s.theme);
  const toggleTheme = useThemeStore((s) => s.toggleTheme);
  const location = useLocation();
  const crumbs = useMemo(() => location.pathname.split("/").filter(Boolean).map((part) => routeNames[part] || part.replace(/-/g," ").replace(/^./,c=>c.toUpperCase())), [location.pathname]);
  return <header className="hagon-topbar app-topbar">
    <div className="topbar-context"><div className="breadcrumb"><Link to={user ? (ROLE_HOME_PATH[user.role] || "/") : "/login"}>Hagon</Link>{crumbs.map((c,i)=><span key={`${c}-${i}`}><ChevronRight size={13}/><strong>{c}</strong></span>)}</div><div className="topbar-subtitle">Business operations workspace</div></div>
    <div className="topbar-actions">
      <div className={`connection-pill ${apiOnline ? "online" : "offline"}`} title={apiOnline ? "API connected" : "API unavailable; cached data may be shown"}>{apiOnline ? <Wifi size={14}/> : <WifiOff size={14}/>}<span>{apiOnline === null ? "Checking" : apiOnline ? "Connected" : "Offline"}</span></div>
      <NotificationsBell />
      <button className="icon-action" onClick={toggleTheme} aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`} title="Change theme">{theme === "dark" ? <Sun size={17}/> : <Moon size={17}/>}</button>
      <div className="topbar-divider" />
      <div className="topbar-user"><div className="topbar-avatar">{(user?.name || "U").slice(0,1).toUpperCase()}</div><div className="topbar-user-copy"><strong>{user?.name || "User"}</strong><span>{user?.role?.replace(/_/g," ") || "Unknown role"}</span></div></div>
      <button className="icon-action logout-action" onClick={logout} title="Sign out" aria-label="Sign out"><LogOut size={17}/></button>
    </div>
  </header>;
}
