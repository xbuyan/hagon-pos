import React, { useState } from "react";
import { X, Tag } from "lucide-react";

interface Props {
  onClose: () => void;
  onSave: (name: string) => Promise<void>;
}

export default function CategoryModal({ onClose, onSave }: Props) {
  const [name, setName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError("Category name is required.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onSave(name.trim());
      onClose();
    } catch (err: any) {
      setError(err?.response?.data?.error || "Failed to create category.");
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-overlay">
      <div style={styles.modalBox}>
        <div style={styles.header}>
          <div style={styles.headerLeft}>
            <Tag size={18} color="var(--hagon-red)" />
            <h2 style={styles.title}>New Product Category</h2>
          </div>
          <button style={styles.closeBtn} onClick={onClose} disabled={submitting}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={styles.body}>
          <div style={styles.field}>
            <label style={styles.label}>Category Name</label>
            <input
              style={styles.input}
              placeholder="e.g. Frozen Foods, Fresh Produce..."
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
              required
            />
          </div>

          {error && <div style={styles.errorBox}>{error}</div>}

          <div style={styles.footer}>
            <button type="button" style={styles.cancelBtn} onClick={onClose} disabled={submitting}>
              Cancel
            </button>
            <button type="submit" style={styles.submitBtn} disabled={submitting}>
              {submitting ? "Saving..." : "Create Category"}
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
    border: "1px solid #1f2937",
    borderRadius: 14,
    width: "100%",
    maxWidth: 400,
    boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.7)",
    overflow: "hidden",
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "16px 20px",
    borderBottom: "1px solid #1f2937",
    backgroundColor: "var(--hagon-surface-2)",
  },
  headerLeft: {
    display: "flex",
    alignItems: "center",
    gap: 8,
  },
  title: {
    fontSize: 15,
    fontWeight: 700,
    color: "var(--hagon-text-pure)",
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 6,
    background: "var(--hagon-border)",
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
    border: "1px solid #28374f",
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
    marginTop: 6,
  },
  cancelBtn: {
    backgroundColor: "var(--hagon-surface-3)",
    color: "var(--hagon-text-main)",
    padding: "8px 16px",
    borderRadius: 8,
    fontSize: 13,
  },
  submitBtn: {
    backgroundColor: "var(--hagon-primary)",
    color: "#fff",
    fontWeight: 600,
    padding: "8px 18px",
    borderRadius: 8,
    fontSize: 13,
  },
};
