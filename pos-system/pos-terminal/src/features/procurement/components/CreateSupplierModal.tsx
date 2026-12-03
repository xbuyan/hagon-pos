import React, { useState } from "react";
import { DataService } from "@/api/dataService";
import { Supplier } from "@/types";
import { X } from "lucide-react";

interface Props {
  onClose: () => void;
  onCreated: () => void;
}

export default function CreateSupplierModal({ onClose, onCreated }: Props) {
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [paymentTerms, setPaymentTerms] = useState("Net 30");
  const [leadTime, setLeadTime] = useState("3");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setError("");
    try {
      await DataService.createSupplier({
        name: name.trim(),
        contact: contact.trim(),
        payment_terms: paymentTerms,
        lead_time_days: Math.max(0, Number.parseInt(leadTime || "0", 10) || 0),
      } as Omit<Supplier, "id">);
      onCreated();
    } catch (createError) {
      setError((createError as { response?: { data?: { error?: string } } }).response?.data?.error ?? (createError instanceof Error ? createError.message : "Could not create supplier."));
    } finally {
      setSaving(false);
    }
  }

  return <div className="modal-overlay">
    <div style={styles.modalBox}>
      <div style={styles.header}>
        <div style={styles.title}>New Supplier Account</div>
        <button type="button" style={styles.closeButton} onClick={onClose} aria-label="Close supplier form"><X size={18} /></button>
      </div>
      <form onSubmit={(event) => void submit(event)} style={styles.form}>
        {error && <div role="alert" style={styles.error}>{error}</div>}
        <label style={styles.field}>Supplier name *<input style={styles.input} placeholder="e.g. Brookside Dairies Ltd" value={name} onChange={(event) => setName(event.target.value)} required /></label>
        <label style={styles.field}>Contact (phone or email)<input style={styles.input} placeholder="orders@supplier.co.ke" value={contact} onChange={(event) => setContact(event.target.value)} /></label>
        <div style={styles.twoColumns}>
          <label style={styles.field}>Payment terms<select style={styles.input} value={paymentTerms} onChange={(event) => setPaymentTerms(event.target.value)}><option value="Net 30">Net 30 Days</option><option value="Net 15">Net 15 Days</option><option value="Cash on Delivery">Cash on Delivery</option><option value="Prepaid">Prepaid</option></select></label>
          <label style={styles.field}>Lead time (days)<input type="number" min="0" style={styles.input} value={leadTime} onChange={(event) => setLeadTime(event.target.value)} /></label>
        </div>
        <div style={styles.actions}>
          <button type="button" style={styles.cancelButton} onClick={onClose}>Cancel</button>
          <button type="submit" style={styles.submitButton} disabled={saving}>{saving ? "Saving..." : "Save Supplier"}</button>
        </div>
      </form>
    </div>
  </div>;
}

const styles: Record<string, React.CSSProperties> = {
  modalBox: {
    width: "min(100%, 520px)",
    maxHeight: "92vh",
    overflowY: "auto",
    background: "var(--hagon-surface-1)",
    color: "var(--hagon-text-main)",
    border: "1px solid var(--hagon-border-strong)",
    borderRadius: 9,
  },
  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 17,
    borderBottom: "1px solid var(--hagon-border)",
  },
  title: {
    fontSize: 15,
    fontWeight: 800,
    color: "var(--hagon-text-pure)",
  },
  closeButton: {
    display: "grid",
    placeItems: "center",
    width: 32,
    height: 32,
    border: "1px solid var(--hagon-border-strong)",
    borderRadius: 5,
    background: "var(--hagon-surface-2)",
    color: "var(--hagon-text-main)",
    cursor: "pointer",
  },
  form: {
    display: "grid",
    gap: 13,
    padding: 17,
  },
  field: {
    display: "grid",
    gap: 6,
    color: "var(--hagon-text-muted)",
    fontSize: 11,
    fontWeight: 750,
  },
  input: {
    width: "100%",
    boxSizing: "border-box",
    padding: "9px 10px",
    border: "1px solid var(--hagon-border-strong)",
    borderRadius: 5,
    background: "var(--hagon-bg)",
    color: "var(--hagon-text-main)",
    fontSize: 12,
  },
  twoColumns: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
    gap: 10,
  },
  actions: {
    display: "flex",
    justifyContent: "flex-end",
    gap: 8,
    marginTop: 4,
  },
  cancelButton: {
    minHeight: 38,
    padding: "0 13px",
    border: "1px solid var(--hagon-border-strong)",
    borderRadius: 6,
    background: "var(--hagon-surface-2)",
    color: "var(--hagon-text-main)",
    fontSize: 12,
    fontWeight: 700,
    cursor: "pointer",
  },
  submitButton: {
    minHeight: 38,
    padding: "0 14px",
    border: "1px solid var(--hagon-primary)",
    borderRadius: 6,
    background: "var(--hagon-primary)",
    color: "#ffffff",
    fontSize: 12,
    fontWeight: 800,
    cursor: "pointer",
  },
  error: {
    padding: 10,
    border: "1px solid rgba(239,68,68,.4)",
    borderRadius: 5,
    background: "rgba(127,29,29,.25)",
    color: "#fecaca",
    fontSize: 12,
  },
};
