import React, { FormEvent, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuthStore } from "@/store/authStore";
import { ShoppingCart, Lock, Mail, ShieldAlert, Sparkles } from "lucide-react";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const login = useAuthStore((s) => s.login);
  const navigate = useNavigate();

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await login(email, password);
      navigate("/");
    } catch (err: any) {
      setError(
        err.response?.data?.error ||
          "Invalid email or password. You can also click one of the quick demo profiles below."
      );
    } finally {
      setLoading(false);
    }
  }

  const fillDemo = (demoEmail: string) => {
    setEmail(demoEmail);
    setPassword("changeme123");
  };

  return (
    <div style={styles.wrap}>
      <div style={styles.card}>
        <div style={styles.header}>
          <div style={styles.logoBadge}>
            <ShoppingCart size={28} color="#fff" />
          </div>
          <h1 style={styles.title}>HAGON POS</h1>
          <p style={styles.subtitle}>Unified Point of Sale &amp; Enterprise Management</p>
        </div>

        <form onSubmit={handleSubmit} style={styles.form}>
          <div style={styles.field}>
            <label style={styles.label}>Email Address</label>
            <div style={styles.inputWrap}>
              <Mail size={16} color="#64748b" style={{ marginLeft: 12 }} />
              <input
                style={styles.input}
                type="email"
                placeholder="name@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
          </div>

          <div style={styles.field}>
            <label style={styles.label}>Password</label>
            <div style={styles.inputWrap}>
              <Lock size={16} color="#64748b" style={{ marginLeft: 12 }} />
              <input
                style={styles.input}
                type="password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
          </div>

          {error && (
            <div style={styles.errorBox}>
              <ShieldAlert size={16} color="#ef4444" style={{ flexShrink: 0 }} />
              <span>{error}</span>
            </div>
          )}

          <button style={styles.button} disabled={loading} type="submit">
            {loading ? "Authenticating..." : "Sign In to Terminal"}
          </button>
        </form>

        {/* Demo Fast Login Pills */}
        <div style={styles.demoSection}>
          <div style={styles.demoLabel}>
            <Sparkles size={13} color="#f59e0b" />
            <span>Fast Demo Sign-In Profiles:</span>
          </div>
          <div style={styles.demoBtns}>
            <button
              type="button"
              style={styles.demoBtn}
              onClick={() => fillDemo("admin@example.com")}
            >
              Admin Owner
            </button>
            <button
              type="button"
              style={styles.demoBtn}
              onClick={() => fillDemo("manager@example.com")}
            >
              Store Manager
            </button>
            <button
              type="button"
              style={styles.demoBtn}
              onClick={() => fillDemo("cashier@example.com")}
            >
              Till Cashier
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  wrap: {
    minHeight: "100vh",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#080c14",
    padding: 20,
    backgroundImage: "radial-gradient(ellipse at top, #141f36 0%, #080c14 70%)",
  },
  card: {
    backgroundColor: "#0e1420",
    border: "1px solid #1e293b",
    padding: "36px 32px",
    borderRadius: 16,
    width: "100%",
    maxWidth: 420,
    display: "flex",
    flexDirection: "column",
    gap: 20,
    boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.7)",
  },
  header: {
    textAlign: "center",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
  },
  logoBadge: {
    width: 56,
    height: 56,
    borderRadius: 14,
    background: "linear-gradient(135deg, #2563eb, #1d4ed8)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    boxShadow: "0 8px 20px rgba(37, 99, 235, 0.4)",
    marginBottom: 14,
  },
  title: {
    fontSize: 22,
    fontWeight: 800,
    fontFamily: "'JetBrains Mono', monospace",
    letterSpacing: "0.05em",
    color: "#ffffff",
  },
  subtitle: {
    fontSize: 12.5,
    color: "#64748b",
    marginTop: 4,
  },
  form: {
    display: "flex",
    flexDirection: "column",
    gap: 14,
  },
  field: {
    display: "flex",
    flexDirection: "column",
    gap: 6,
  },
  label: {
    fontSize: 12,
    fontWeight: 600,
    color: "#cbd5e1",
  },
  inputWrap: {
    display: "flex",
    alignItems: "center",
    backgroundColor: "#141c2c",
    border: "1px solid #28374f",
    borderRadius: 8,
  },
  input: {
    flex: 1,
    backgroundColor: "transparent",
    border: "none",
    padding: "11px 12px",
    color: "#f8fafc",
    fontSize: 14,
    outline: "none",
  },
  errorBox: {
    backgroundColor: "rgba(239, 68, 68, 0.12)",
    border: "1px solid rgba(239, 68, 68, 0.25)",
    color: "#f87171",
    padding: "10px 12px",
    borderRadius: 8,
    fontSize: 12,
    display: "flex",
    gap: 8,
    alignItems: "center",
  },
  button: {
    marginTop: 6,
    padding: "12px",
    borderRadius: 8,
    border: "none",
    background: "linear-gradient(135deg, #2563eb, #1d4ed8)",
    color: "#fff",
    fontWeight: 700,
    fontSize: 14,
    cursor: "pointer",
    boxShadow: "0 4px 12px rgba(37, 99, 235, 0.35)",
  },
  demoSection: {
    borderTop: "1px solid #1e293b",
    paddingTop: 16,
    display: "flex",
    flexDirection: "column",
    gap: 8,
  },
  demoLabel: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    fontSize: 11,
    fontWeight: 600,
    color: "#94a3b8",
  },
  demoBtns: {
    display: "flex",
    gap: 8,
  },
  demoBtn: {
    flex: 1,
    padding: "6px 8px",
    borderRadius: 6,
    backgroundColor: "#162032",
    border: "1px solid #233148",
    color: "#94a3b8",
    fontSize: 11,
    fontWeight: 600,
  },
};
