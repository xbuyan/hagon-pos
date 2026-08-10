"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth";

const LINKS = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/products", label: "Products" },
  { href: "/managers", label: "Managers" },
  { href: "/reports", label: "Sales Reports" },
];

export default function Sidebar() {
  const pathname = usePathname();
  const { user, logout } = useAuth();

  return (
    <aside style={styles.wrap}>
      <div>
        <h1 style={styles.brand}>POS Admin</h1>
        <nav style={styles.nav}>
          {LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              style={{
                ...styles.link,
                ...(pathname === link.href ? styles.linkActive : {}),
              }}
            >
              {link.label}
            </Link>
          ))}
        </nav>
      </div>

      <div style={styles.userBox}>
        <div style={styles.userName}>{user?.name}</div>
        <div style={styles.userEmail}>{user?.email}</div>
        <button style={styles.logoutBtn} onClick={logout}>
          Log out
        </button>
      </div>
    </aside>
  );
}

const styles: Record<string, React.CSSProperties> = {
  wrap: {
    width: 220,
    background: "#0f172a",
    color: "#fff",
    height: "100vh",
    display: "flex",
    flexDirection: "column",
    justifyContent: "space-between",
    padding: 20,
    position: "sticky",
    top: 0,
  },
  brand: { fontSize: 18, margin: "0 0 24px" },
  nav: { display: "flex", flexDirection: "column", gap: 4 },
  link: {
    padding: "10px 12px",
    borderRadius: 8,
    fontSize: 14,
    color: "#cbd5e1",
  },
  linkActive: { background: "#1e293b", color: "#fff", fontWeight: 600 },
  userBox: { borderTop: "1px solid #1e293b", paddingTop: 16 },
  userName: { fontSize: 13, fontWeight: 600 },
  userEmail: { fontSize: 11, color: "#94a3b8", marginBottom: 10 },
  logoutBtn: {
    width: "100%",
    padding: 8,
    borderRadius: 6,
    border: "1px solid #334155",
    background: "transparent",
    color: "#fff",
    cursor: "pointer",
    fontSize: 13,
  },
};
