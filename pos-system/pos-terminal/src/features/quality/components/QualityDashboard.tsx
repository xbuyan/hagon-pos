import { useEffect, useState } from "react";
import { ClipboardCheck, RefreshCw, ShieldCheck } from "lucide-react";
import { DataService } from "@/api/dataService";
import type { QualityStatus } from "@/types";

type InspectionSource = "GRN" | "RETURN";

interface PendingInspection {
  reference: string;
  source_type: InspectionSource;
  product_id: string;
  item_name: string;
  quantity: number;
  unit: string;
  details: string;
}

interface InspectionDraft {
  item: PendingInspection;
  quantity: string;
  status: QualityStatus;
  findings: string;
}

function responseError(error: unknown, fallback: string): string {
  const message = (error as { response?: { data?: { error?: string } } }).response?.data?.error;
  return message ?? (error instanceof Error ? error.message : fallback);
}

export default function QualityDashboard() {
  const [pending, setPending] = useState<PendingInspection[]>([]);
  const [history, setHistory] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<InspectionDraft | null>(null);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const [pendingResponse, historyResponse] = await Promise.all([
        DataService.getQualityPending(),
        DataService.getQualityInspections(),
      ]);
      setPending(pendingResponse);
      setHistory(historyResponse);
    } catch (loadError) {
      setError(responseError(loadError, "Could not load quality inspection records."));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, []);

  const openInspection = (item: PendingInspection) => {
    setDraft({ item, quantity: String(item.quantity), status: "passed", findings: "" });
    setError("");
  };

  const submitInspection = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!draft) return;
    const quantity = Number(draft.quantity);
    if (!Number.isInteger(quantity) || quantity <= 0 || quantity > draft.item.quantity) {
      setError(`Enter a whole quantity from 1 to ${draft.item.quantity} ${draft.item.unit}.`);
      return;
    }
    setSaving(true);
    setError("");
    try {
      await DataService.createQualityInspection({
        reference: draft.item.reference,
        item_name: draft.item.item_name,
        product_id: draft.item.product_id,
        quantity_inspected: quantity,
        status: draft.status,
        findings: draft.findings.trim(),
      });
      setDraft(null);
      await load();
    } catch (saveError) {
      setError(responseError(saveError, "Could not save the inspection decision."));
    } finally {
      setSaving(false);
    }
  };

  const grnCount = pending.filter((item) => item.source_type === "GRN").length;
  const returnCount = pending.filter((item) => item.source_type === "RETURN").length;
  const pendingUnits = pending.reduce((total, item) => total + item.quantity, 0);

  return (
    <div className="quality-dashboard" style={styles.page}>
      <header style={styles.header}>
        <div>
          <div style={styles.eyebrow}>QUALITY CONTROL / STOCK RELEASE</div>
          <h1 style={styles.title}>Quality Inspections</h1>
            <p style={styles.subtitle}>Received goods and customer returns stay out of saleable stock until inspection passes.</p>
        </div>
        <button type="button" style={styles.refreshButton} onClick={() => void load()} disabled={loading} aria-label="Refresh inspection queue">
          <RefreshCw size={15} /> Refresh
        </button>
      </header>

      {error && <div role="alert" style={styles.error}>{error}</div>}

      <section className="quality-metrics" style={styles.metrics} aria-label="Pending inspection summary">
        <Metric label="HELD GRNs" value={String(grnCount)} />
        <Metric label="QUARANTINED RETURNS" value={String(returnCount)} />
        <Metric label="UNRELEASED UNITS" value={String(pendingUnits)} accent={pendingUnits > 0} />
      </section>

      {draft && <section style={styles.formPanel}>
        <div style={styles.formHeader}>
          <div>
            <h2 style={styles.sectionTitle}>Inspect {draft.item.item_name}</h2>
            <p style={styles.muted}>{draft.item.source_type} {draft.item.reference} · {draft.item.quantity} {draft.item.unit} pending</p>
          </div>
          <button type="button" style={styles.cancelButton} onClick={() => setDraft(null)} disabled={saving}>Cancel</button>
        </div>
        <form className="quality-form" onSubmit={(event) => void submitInspection(event)} style={styles.form}>
          <label style={styles.field}>Inspected quantity ({draft.item.unit})
            <input style={styles.input} type="number" min="1" max={draft.item.quantity} step="1" value={draft.quantity} onChange={(event) => setDraft((current) => current ? { ...current, quantity: event.target.value } : current)} required />
          </label>
          <label style={styles.field}>Inspection result
            <select style={styles.input} value={draft.status} onChange={(event) => setDraft((current) => current ? { ...current, status: event.target.value as QualityStatus } : current)}>
              <option value="passed">Passed - release inspected quantity</option>
              <option value="failed">Failed - keep held</option>
              <option value="rework">Rework - keep held</option>
              <option value="pending">Pending - keep held</option>
            </select>
          </label>
          <label style={{ ...styles.field, gridColumn: "1 / -1" }}>Findings
            <textarea style={{ ...styles.input, minHeight: 72, resize: "vertical" }} value={draft.findings} onChange={(event) => setDraft((current) => current ? { ...current, findings: event.target.value } : current)} />
          </label>
          <div style={styles.formActions}>
            <button type="submit" style={styles.submitButton} disabled={saving}>{saving ? "Saving..." : draft.status === "passed" ? "Confirm inspection and release" : "Save inspection"}</button>
          </div>
        </form>
      </section>}

      <section style={styles.panel}>
        <div style={styles.panelHeader}>
          <div><h2 style={styles.sectionTitle}>Pending inspection queue</h2><p style={styles.muted}>Passing inspection releases only the inspected quantity.</p></div>
          <span style={styles.count}>{pending.length} lines</span>
        </div>
        {loading ? <div style={styles.empty}>Loading inspection queue...</div> : pending.length === 0 ? (
          <div style={styles.empty}><ShieldCheck size={20} /> No GRN or return quantities are waiting for inspection.</div>
        ) : (
          <div style={styles.tableScroll}>
            <table style={styles.table}>
              <thead><tr><th>Source</th><th>Reference</th><th>Product</th><th>Details</th><th style={{ textAlign: "right" }}>Pending</th><th /></tr></thead>
              <tbody>{pending.map((item) => (
                <tr key={`${item.source_type}:${item.reference}:${item.product_id}`}>
                  <td><span style={styles.sourceBadge}>{item.source_type}</span></td>
                  <td style={styles.mono}>{item.reference}</td>
                  <td><strong>{item.item_name}</strong><div style={styles.muted}>{item.product_id}</div></td>
                  <td style={styles.details}>{item.details}</td>
                  <td style={styles.quantity}>{item.quantity} {item.unit}</td>
                  <td><button type="button" style={styles.inspectButton} onClick={() => openInspection(item)}><ClipboardCheck size={14} /> Inspect</button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>

      <section style={styles.panel}>
        <div style={styles.panelHeader}><div><h2 style={styles.sectionTitle}>Recent inspection decisions</h2><p style={styles.muted}>Inspector identity comes from the signed-in account.</p></div><span style={styles.count}>{history.length} records</span></div>
        {history.length === 0 ? <div style={styles.empty}>No inspection decisions recorded yet.</div> : <div style={styles.tableScroll}>
          <table style={styles.table}><thead><tr><th>Reference</th><th>Product</th><th>Inspector</th><th>Result</th><th>Released</th><th>Time</th></tr></thead>
            <tbody>{history.slice(0, 30).map((entry, index) => <tr key={String(entry.id ?? index)}>
              <td style={styles.mono}>{String(entry.reference ?? "-")}</td>
              <td>{String(entry.item_name ?? "-")}</td>
              <td>{String(entry.inspector ?? "-")}</td>
              <td><span style={entry.status === "passed" ? styles.passedBadge : styles.sourceBadge}>{String(entry.status ?? "-")}</span></td>
              <td>{String(entry.quantity_released ?? 0)} / {String(entry.quantity_inspected ?? 0)}</td>
              <td>{entry.inspected_at ? new Date(String(entry.inspected_at)).toLocaleString() : "-"}</td>
            </tr>)}</tbody>
          </table>
        </div>}
      </section>
    </div>
  );
}

function Metric({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) {
  return <div style={styles.metric}><span style={styles.metricLabel}>{label}</span><strong style={{ ...styles.metricValue, ...(accent ? styles.metricAccent : {}) }}>{value}</strong></div>;
}

const styles: Record<string, React.CSSProperties> = {
  page: { padding: 26, display: "grid", gap: 16, color: "var(--hagon-text-main)" },
  header: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14, flexWrap: "wrap" },
  eyebrow: { color: "var(--hagon-text-muted)", fontSize: 11, fontWeight: 800 },
  title: { marginTop: 4, color: "var(--hagon-text-pure)", fontSize: 25, fontWeight: 800 },
  subtitle: { marginTop: 4, color: "var(--hagon-text-muted)", fontSize: 13 },
  refreshButton: { display: "inline-flex", alignItems: "center", gap: 7, padding: "8px 11px", borderRadius: 5, border: "1px solid var(--hagon-border)", background: "var(--hagon-surface-1)", color: "var(--hagon-text-main)", fontWeight: 700, cursor: "pointer" },
  metrics: { display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 10 },
  metric: { display: "grid", gap: 6, padding: "13px 15px", border: "1px solid var(--hagon-border)", borderRadius: 6, background: "var(--hagon-surface-1)" },
  metricLabel: { color: "var(--hagon-text-muted)", fontSize: 10, fontWeight: 800 },
  metricValue: { color: "var(--hagon-text-pure)", fontSize: 22, fontFamily: "var(--font-mono)" },
  metricAccent: { color: "var(--hagon-amber)" },
  panel: { overflow: "hidden", border: "1px solid var(--hagon-border)", borderRadius: 6, background: "var(--hagon-surface-0)" },
  panelHeader: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: 15, borderBottom: "1px solid var(--hagon-border)" },
  sectionTitle: { color: "var(--hagon-text-pure)", fontSize: 15, fontWeight: 800 },
  muted: { color: "var(--hagon-text-muted)", fontSize: 11, lineHeight: 1.45 },
  count: { whiteSpace: "nowrap", color: "var(--hagon-text-muted)", fontSize: 11, fontWeight: 700 },
  empty: { minHeight: 95, display: "flex", alignItems: "center", justifyContent: "center", gap: 8, padding: 20, color: "var(--hagon-text-muted)", fontSize: 13 },
  tableScroll: { overflowX: "auto" },
  table: { width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: 12 },
  sourceBadge: { display: "inline-flex", padding: "3px 6px", borderRadius: 4, background: "var(--hagon-surface-2)", color: "var(--hagon-text-main)", fontWeight: 800, fontSize: 10 },
  passedBadge: { display: "inline-flex", padding: "3px 6px", borderRadius: 4, background: "rgba(16,185,129,.12)", color: "#059669", fontWeight: 800, fontSize: 10 },
  mono: { fontFamily: "var(--font-mono)", whiteSpace: "nowrap" },
  details: { color: "var(--hagon-text-muted)" },
  quantity: { textAlign: "right", whiteSpace: "nowrap", fontWeight: 800 },
  inspectButton: { display: "inline-flex", alignItems: "center", gap: 5, padding: "7px 10px", borderRadius: 5, border: "1px solid var(--hagon-red)", background: "var(--hagon-red)", color: "#fff", fontWeight: 700, whiteSpace: "nowrap", cursor: "pointer" },
  formPanel: { display: "grid", gap: 14, padding: 18, border: "1px solid var(--hagon-border-strong)", borderLeft: "3px solid var(--hagon-red)", borderRadius: 6, background: "var(--hagon-surface-1)" },
  formHeader: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 },
  form: { display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 11 },
  field: { display: "grid", gap: 5, color: "var(--hagon-text-muted)", fontSize: 11, fontWeight: 700 },
  input: { width: "100%", boxSizing: "border-box", padding: "8px 9px", border: "1px solid var(--hagon-border-strong)", borderRadius: 5, background: "var(--hagon-bg)", color: "var(--hagon-text-main)", font: "inherit", fontSize: 12 },
  formActions: { gridColumn: "1 / -1", display: "flex", justifyContent: "flex-end" },
  submitButton: { display: "inline-flex", alignItems: "center", gap: 7, padding: "9px 14px", border: "1px solid var(--hagon-red)", borderRadius: 5, background: "var(--hagon-red)", color: "#fff", fontWeight: 800, cursor: "pointer" },
  cancelButton: { padding: "7px 10px", border: "1px solid var(--hagon-border)", borderRadius: 5, background: "var(--hagon-bg)", color: "var(--hagon-text-main)", fontWeight: 700, cursor: "pointer" },
  error: { padding: 11, border: "1px solid var(--hagon-border-red)", borderRadius: 5, background: "var(--hagon-red-subtle)", color: "var(--hagon-red-hover)", fontSize: 12 },
};
