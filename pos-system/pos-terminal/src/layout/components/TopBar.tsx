import {
  Flame,
  LogOut,
  Moon,
  ShieldCheck,
  Store as StoreIcon,
  Sun,
  Wifi,
  WifiOff,
} from "lucide-react";
import NotificationsBell from "@/features/notifications/components/NotificationsBell";
import { useAuthStore } from "@/store/authStore";
import { useThemeStore } from "@/store/themeStore";

interface Props {
  apiOnline: boolean | null;
}

export default function TopBar({ apiOnline }: Props) {
  const { user, logout } = useAuthStore();
  const theme = useThemeStore((state) => state.theme);
  const toggleTheme = useThemeStore((state) => state.toggleTheme);
  const userRole = user?.role;

  return (
    <header style={styles.topbar} className="no-print app-topbar">
      <div style={styles.brandGroup}>
        <div style={styles.logoBadge}><Flame size={20} color="#ffffff" /></div>
        <div>
          <div style={styles.brandTitle} className="topbar-primary-text">HAGON <span className="topbar-accent">POS</span></div>
          <div style={styles.brandSubtitle} className="topbar-secondary-text">POINT OF SALE</div>
        </div>
      </div>

      <div style={styles.centerGroup}>
        <div style={styles.storeBadgeWrap}>
          <StoreIcon size={14} color="#ef4444" className="topbar-accent-icon" />
          <span className="topbar-primary-text">{user?.store_name || "Store not assigned"}</span>
        </div>
        <div
          style={{ ...styles.statusTag, ...(apiOnline ? styles.statusOnline : styles.statusOffline) }}
          title={apiOnline ? "Go API is responding" : "Go API is unreachable"}
        >
          {apiOnline ? <><Wifi size={13} color="#22c55e" /><span className="topbar-online">ONLINE</span></> : <><WifiOff size={13} color="#ef4444" /><span className="topbar-offline">OFFLINE</span></>}
        </div>
      </div>

      <div style={styles.userProfileGroup}>
        <NotificationsBell />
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
          <span style={styles.roleText} className="topbar-accent">{userRole?.toUpperCase() || "UNKNOWN"}</span>
        </div>
        <div style={styles.userInfo}>
          <span style={styles.userName} className="topbar-primary-text">{user?.name || "User"}</span>
          <span style={styles.userEmail} className="topbar-secondary-text">{user?.email || ""}</span>
        </div>
        <button style={styles.logoutBtn} onClick={logout} title="Sign Out"><LogOut size={16} /></button>
      </div>
    </header>
  );
}

const styles: Record<string, React.CSSProperties> = {
  topbar: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 16,
    padding: "10px 20px",
    backgroundColor: "var(--hagon-surface-0)",
    borderBottom: "1px solid var(--hagon-border)",
    position: "sticky",
    top: 0,
    zIndex: 100,
    color: "var(--hagon-text-main)",
  },
  brandGroup: { display: "flex", alignItems: "center", gap: 12 },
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
  brandTitle: { fontFamily: "'JetBrains Mono', monospace", fontSize: 15, fontWeight: 900, letterSpacing: "0.12em", color: "var(--hagon-text-main)" },
  brandSubtitle: { fontSize: 9.5, fontWeight: 700, letterSpacing: "0.08em", color: "var(--hagon-text-muted)" },
  centerGroup: { display: "flex", alignItems: "center", gap: 12 },
  storeBadgeWrap: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    background: "var(--hagon-surface-1)",
    border: "1px solid var(--hagon-border)",
    color: "var(--hagon-text-main)",
    padding: "6px 12px",
    borderRadius: 6,
    fontSize: 12.5,
    fontWeight: 600,
    whiteSpace: "nowrap",
  },
  statusTag: { display: "flex", alignItems: "center", gap: 6, fontSize: 11, fontWeight: 800, letterSpacing: "0.05em", padding: "5px 10px", borderRadius: 6, border: "1px solid transparent" },
  statusOnline: {
    color: "#4ade80",
    borderColor: "rgba(34, 197, 94, 0.25)",
  },
  statusOffline: { backgroundColor: "rgba(239, 68, 68, 0.12)", color: "#f87171", borderColor: "rgba(239, 68, 68, 0.3)" },
  userProfileGroup: { display: "flex", alignItems: "center", gap: 12 },
  themeToggle: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    width: 34,
    height: 34,
    borderRadius: 6,
    background: "var(--hagon-surface-1)",
    color: "var(--hagon-text-main)",
    border: "1px solid var(--hagon-border)",
    cursor: "pointer",
  },
  roleBadge: { display: "flex", alignItems: "center", gap: 6, background: "var(--hagon-surface-1)", border: "1px solid var(--hagon-border)", padding: "5px 10px", borderRadius: 6 },
  roleText: { fontSize: 11, fontWeight: 800, color: "#ef4444", letterSpacing: "0.05em" },
  userInfo: { display: "flex", flexDirection: "column", alignItems: "flex-end" },
  userName: { fontSize: 12.5, fontWeight: 700, color: "var(--hagon-text-main)" },
  userEmail: { fontSize: 10.5, color: "var(--hagon-text-muted)" },
  logoutBtn: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    width: 34,
    height: 34,
    borderRadius: 6,
    background: "var(--hagon-surface-1)",
    border: "1px solid var(--hagon-border)",
    color: "var(--hagon-text-muted)",
    cursor: "pointer",
  },
};
