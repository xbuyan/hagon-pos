import React, { useState } from "react";
import { RoleInfo, Store } from "@/types";
import { X, UserPlus } from "lucide-react";

interface Props {
  roles: RoleInfo[];
  stores: Store[];
  onClose: () => void;
  onSave: (data: {
    name: string;
    email: string;
    password: string;
    role_id: string;
    store_id: string;
  }) => Promise<void>;
}

export default function StaffModal({ roles, stores, onClose, onSave }: Props) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [roleId, setRoleId] = useState(roles[0]?.id || "role-cashier");
  const [storeId, setStoreId] = useState(stores[0]?.id || "store-1");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError("Staff name is required.");
      return;
    }
    if (!email.trim()) {
      setError("Staff email is required.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (roles.length === 0 || stores.length === 0 || !roleId || !storeId) {
      setError("Load at least one role and store before creating a staff account.");
      return;
    }

    setSubmitting(true);
    try {
      await onSave({
        name: name.trim(),
        email: email.trim(),
        password,
        role_id: roleId,
        store_id: storeId,
      });
      onClose();
    } catch (err: any) {
      setError(err?.response?.data?.error || "Failed to create staff account.");
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-overlay">
      <div style={styles.modalBox}>
        <div style={styles.header}>
          <div style={styles.headerLeft}>
            <UserPlus size={18} color="#dc2626" />
            <div>
              <h2 style={styles.title}>New Staff Account</h2>
              <div style={styles.subtitle}>Create staff accounts and assign store or quality roles</div>
            </div>
          </div>
          <button style={styles.closeBtn} onClick={onClose} disabled={submitting}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={styles.body}>
          <div style={styles.field}>
            <label style={styles.label}>Full Name</label>
            <input
              style={styles.input}
              placeholder="e.g. John Doe"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <div style={styles.field}>
            <label style={styles.label}>Email Address</label>
            <input
              type="email"
              style={styles.input}
              placeholder="e.g. john@hagon.co.ke"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div style={styles.field}>
            <label style={styles.label}>Temporary Password</label>
            <input
              type="password"
              style={styles.input}
              placeholder="Minimum 8 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>

          {(roles.length === 0 || stores.length === 0) && (
            <div role="alert" style={styles.errorBox}>
              Staff creation requires roles and store branches from the server. Refresh the administration page and try again.
            </div>
          )}

          <div style={styles.grid2}>
            <div style={styles.field}>
              <label style={styles.label}>Assigned Role</label>
              <select
                style={styles.select}
                value={roleId}
                onChange={(e) => setRoleId(e.target.value)}
                required
              >
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name.toUpperCase().replace(/_/g, " ")} {r.description ? `(${r.description})` : ""}
                  </option>
                ))}
              </select>
            </div>

            <div style={styles.field}>
              <label style={styles.label}>Store Branch</label>
              <select
                style={styles.select}
                value={storeId}
                onChange={(e) => setStoreId(e.target.value)}
                required
              >
                {stores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} {s.location ? `(${s.location})` : ""}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {error && <div style={styles.errorBox}>{error}</div>}

          <div style={styles.footer}>
            <button type="button" style={styles.cancelBtn} onClick={onClose} disabled={submitting}>
              Cancel
            </button>
            <button
              type="submit"
              style={styles.submitBtn}
              disabled={submitting || roles.length === 0 || stores.length === 0}
            >
              {submitting ? "Creating..." : "Create Staff Account"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  modalBox: {
    backgroundColor: "var(--hagon-surface-1)",
    border: "1px solid var(--hagon-border)",
    borderRadius: 16,
    width: "100%",
    maxWidth: 500,
    boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.7)",
    overflow: "hidden",
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "16px 20px",
    borderBottom: "1px solid var(--hagon-border)",
    backgroundColor: "var(--hagon-surface-2)",
  },
  headerLeft: {
    display: "flex",
    alignItems: "center",
    gap: 10,
  },
  title: {
    fontSize: 16,
    fontWeight: 700,
    color: "var(--hagon-text-pure)",
  },
  subtitle: {
    fontSize: 12,
    color: "var(--hagon-text-muted)",
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    background: "var(--hagon-surface-3)",
    color: "var(--hagon-text-muted)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  body: {
    padding: 20,
    display: "flex",
    flexDirection: "column",
    gap: 14,
  },
  grid2: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: 12,
  },
  field: {
    display: "flex",
    flexDirection: "column",
    gap: 4,
  },
  label: {
    fontSize: 12,
    fontWeight: 600,
    color: "var(--hagon-text-main)",
  },
  input: {
    backgroundColor: "var(--hagon-bg)",
    border: "1px solid var(--hagon-border-strong)",
    borderRadius: 8,
    padding: "9px 12px",
    color: "var(--hagon-text-pure)",
    fontSize: 13,
    outline: "none",
  },
  select: {
    backgroundColor: "var(--hagon-bg)",
    border: "1px solid var(--hagon-border-strong)",
    borderRadius: 8,
    padding: "9px 12px",
    color: "var(--hagon-text-pure)",
    fontSize: 13,
    outline: "none",
  },
  errorBox: {
    backgroundColor: "rgba(239, 68, 68, 0.15)",
    border: "1px solid rgba(239, 68, 68, 0.3)",
    color: "#f87171",
    padding: "8px 12px",
    borderRadius: 8,
    fontSize: 12,
  },
  footer: {
    display: "flex",
    justifyContent: "flex-end",
    gap: 10,
    marginTop: 8,
  },
  cancelBtn: {
    backgroundColor: "var(--hagon-surface-3)",
    color: "var(--hagon-text-main)",
    padding: "10px 18px",
    borderRadius: 8,
    fontSize: 13,
  },
  submitBtn: {
    backgroundColor: "var(--hagon-red)",
    color: "#fff",
    border: "1px solid var(--hagon-red-hover)",
    cursor: "pointer",
    fontWeight: 600,
    padding: "10px 20px",
    borderRadius: 8,
    fontSize: 13,
  },
};
