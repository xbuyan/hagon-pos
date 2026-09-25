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
    backgroundColor: "#09090b",
    padding: 20,
    backgroundImage: "radial-gradient(ellipse at top, #260c0e 0%, #09090b 70%)",
  },
  card: {
    backgroundColor: "#121215",
    border: "1px solid #27272a",
    padding: "36px 32px",
    borderRadius: 12,
    width: "100%",
    maxWidth: 420,
    display: "flex",
    flexDirection: "column",
    gap: 20,
    boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.85)",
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
    borderRadius: 12,
    background: "linear-gradient(135deg, #dc2626, #991b1b)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    boxShadow: "0 8px 24px rgba(220, 38, 38, 0.4)",
    marginBottom: 14,
    border: "1px solid #ef4444",
  },
  title: {
    fontSize: 22,
    fontWeight: 900,
    fontFamily: "'JetBrains Mono', monospace",
    letterSpacing: "0.08em",
    color: "#f4f4f5",
  },
  subtitle: {
    fontSize: 12,
    fontWeight: 600,
    color: "#71717a",
    marginTop: 4,
    letterSpacing: "0.04em",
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
    fontSize: 11.5,
    fontWeight: 700,
    color: "#a1a1aa",
    letterSpacing: "0.02em",
  },
  inputWrap: {
    display: "flex",
    alignItems: "center",
    backgroundColor: "#18181b",
    border: "1px solid #27272a",
    borderRadius: 6,
  },
  input: {
    flex: 1,
    backgroundColor: "transparent",
    border: "none",
    padding: "11px 12px",
    color: "#f4f4f5",
    fontSize: 13.5,
    outline: "none",
  },
  errorBox: {
    backgroundColor: "rgba(239, 68, 68, 0.12)",
    border: "1px solid rgba(239, 68, 68, 0.25)",
    color: "#f87171",
    padding: "10px 12px",
    borderRadius: 6,
    fontSize: 12,
    display: "flex",
    gap: 8,
    alignItems: "center",
  },
  button: {
    marginTop: 6,
    padding: "12px",
    borderRadius: 6,
    border: "1px solid #ef4444",
    background: "linear-gradient(135deg, #dc2626, #b91c1c)",
    color: "#ffffff",
    fontWeight: 800,
    fontSize: 13.5,
    letterSpacing: "0.04em",
    cursor: "pointer",
    boxShadow: "0 4px 14px rgba(220, 38, 38, 0.4)",
  },
  demoSection: {
    borderTop: "1px solid #27272a",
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
    fontWeight: 700,
    color: "#a1a1aa",
    letterSpacing: "0.04em",
  },
  demoBtns: {
    display: "flex",
    gap: 8,
  },
  demoBtn: {
    flex: 1,
    padding: "7px 8px",
    borderRadius: 6,
    backgroundColor: "#18181b",
    border: "1px solid #27272a",
    color: "#e4e4e7",
    fontSize: 11,
    fontWeight: 700,
    cursor: "pointer",
  },
};
