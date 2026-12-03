import { useEffect, useState } from "react";
import { AlertTriangle, RefreshCw, ShieldAlert, Sparkles } from "lucide-react";
import { askAssistant } from "@/api/assistant";
import { DataService } from "@/api/dataService";
import { formatMoney } from "@/hooks/money";
import type { Sale } from "@/types";

type SignalKind = "Large discount" | "Unusually high ticket" | "Voided or refunded";

interface ReviewSignal {
  id: string;
  sale: Sale;
  kind: SignalKind;
  detail: string;
}

function buildSignals(sales: Sale[]): ReviewSignal[] {
  const completed = sales.filter((sale) => sale.status === "completed");
  const sortedTotals = completed.map((sale) => sale.total_cents).sort((a, b) => a - b);
  const medianTicket = sortedTotals.length
    ? sortedTotals[Math.floor(sortedTotals.length / 2)]
    : 0;

  return sales.flatMap((sale) => {
    const signals: ReviewSignal[] = [];
    if (sale.status === "voided" || sale.status === "refunded") {
      signals.push({
        id: `${sale.id}-reversal`,
        sale,
        kind: "Voided or refunded",
        detail: `Transaction status is ${sale.status}; verify the reason and approval trail.`,
      });
    }
    if (
      sale.status === "completed" &&
      sale.subtotal_cents > 0 &&
      sale.discount_cents >= 5000 &&
      sale.discount_cents >= sale.subtotal_cents * 0.3
    ) {
      signals.push({
        id: `${sale.id}-discount`,
        sale,
        kind: "Large discount",
        detail: `Discount is ${Math.round((sale.discount_cents / Math.max(sale.subtotal_cents, 1)) * 100)}% of subtotal.`,
      });
    }
    if (
      sale.status === "completed" &&
      medianTicket > 0 &&
      sale.total_cents >= medianTicket * 3
    ) {
      signals.push({
        id: `${sale.id}-ticket`,
        sale,
        kind: "Unusually high ticket",
        detail: `Total is at least 3x the ${formatMoney(medianTicket)} median ticket.`,
      });
    }
    return signals;
  }).sort((a, b) => new Date(b.sale.created_at).getTime() - new Date(a.sale.created_at).getTime());
}

export default function FraudAnomalies() {
  const [sales, setSales] = useState<Sale[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshCount, setRefreshCount] = useState(0);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiReview, setAiReview] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const loadSales = async () => {
      setLoading(true);
      setLoadError(null);
      const end = new Date();
      const start = new Date(end.getTime() - 30 * 24 * 60 * 60 * 1000);
      try {
        const data = await DataService.getSales(start.toISOString().slice(0, 10), end.toISOString().slice(0, 10));
        if (active) setSales(data);
      } catch {
        if (active) setLoadError("Transaction data could not be loaded. Check the API connection and retry.");
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadSales();
    return () => { active = false; };
  }, [refreshCount]);

  const signals = buildSignals(sales);
  const completedCount = sales.filter((sale) => sale.status === "completed").length;
  const reversalCount = sales.filter((sale) => sale.status === "voided" || sale.status === "refunded").length;
  const completedValue = sales.filter((sale) => sale.status === "completed").reduce((sum, sale) => sum + sale.total_cents, 0);

  const runAiReview = async () => {
    setAiLoading(true);
    setAiError(null);
    setAiReview(null);
    const signalCounts = signals.reduce<Record<string, number>>((counts, signal) => {
      counts[signal.kind] = (counts[signal.kind] || 0) + 1;
      return counts;
    }, {});
    try {
      const answer = await askAssistant(
        `Review this redacted, rule-generated POS risk summary for the last 30 days. These are review signals, not confirmed fraud. Explain plausible benign causes, prioritize any follow-up checks, and avoid claiming wrongdoing. Do not request personal customer data. Summary: ${JSON.stringify({ total_transactions: sales.length, completed_transactions: completedCount, reversed_transactions: reversalCount, completed_sales_value_cents: completedValue, signal_count: signals.length, signal_counts: signalCounts })}`,
        []
      );
      setAiReview(answer);
    } catch {
      setAiError("The AI review is unavailable right now. The transaction signals remain available below.");
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div style={styles.page}>
      <header style={styles.header}>
        <div>
          <div style={styles.eyebrow}>ADMIN CONTROLS / 30-DAY REVIEW</div>
          <h1 style={styles.title}>Fraud &amp; Anomalies</h1>
          <p style={styles.subtitle}>Transaction patterns for investigation. Automated signals are not findings of fraud.</p>
        </div>
        <div style={styles.actions}>
          <button type="button" style={styles.secondaryButton} onClick={() => setRefreshCount((count) => count + 1)} disabled={loading}>
            <RefreshCw size={15} /> Refresh
          </button>
          <button type="button" style={styles.primaryButton} onClick={runAiReview} disabled={loading || aiLoading || sales.length === 0}>
            <Sparkles size={15} /> {aiLoading ? "Reviewing..." : "AI review"}
          </button>
        </div>
      </header>

      {loadError && <div role="alert" style={styles.error}>{loadError}</div>}

      <section style={styles.metrics} className="anomaly-metrics" aria-label="Transaction summary">
        <Metric label="TRANSACTIONS" value={loading ? "..." : String(sales.length)} />
        <Metric label="COMPLETED" value={loading ? "..." : String(completedCount)} />
        <Metric label="REVERSED" value={loading ? "..." : String(reversalCount)} />
        <Metric label="REVIEW SIGNALS" value={loading ? "..." : String(signals.length)} accent={signals.length > 0} />
      </section>

      <section style={styles.aiPanel} aria-labelledby="ai-review-heading">
        <div style={styles.aiPanelHeader}>
          <div style={styles.aiIcon}><Sparkles size={17} /></div>
          <div>
            <h2 id="ai-review-heading" style={styles.sectionTitle}>AI-assisted review</h2>
            <p style={styles.muted}>Uses aggregate signal counts only; customer details are not sent.</p>
          </div>
        </div>
        {aiLoading ? <p style={styles.aiText}>Reviewing the current 30-day summary...</p> : null}
        {aiError && <p role="alert" style={styles.errorText}>{aiError}</p>}
        {aiReview && <p style={styles.aiText}>{aiReview}</p>}
        {!aiLoading && !aiError && !aiReview && <p style={styles.muted}>Run an AI review to get context and suggested checks for the signals below.</p>}
      </section>

      <section style={styles.tablePanel} aria-labelledby="signals-heading">
        <div style={styles.tableHeader}>
          <div>
            <h2 id="signals-heading" style={styles.sectionTitle}>Transaction signals</h2>
            <p style={styles.muted}>Large discounts (30% or more), tickets at least 3x the median, and reversals.</p>
          </div>
          <span style={styles.periodLabel}>LAST 30 DAYS</span>
        </div>
        {loading ? <div style={styles.empty}>Loading transaction history...</div> : signals.length === 0 ? (
          <div style={styles.empty}><ShieldAlert size={20} /> No transactions met the current review thresholds.</div>
        ) : (
          <div style={styles.tableScroll}>
            <table style={styles.table}>
              <thead><tr><th>Signal</th><th>Receipt</th><th>Cashier</th><th>Time</th><th>Details</th><th style={{ textAlign: "right" }}>Amount</th></tr></thead>
              <tbody>{signals.map((signal) => (
                <tr key={signal.id}>
                  <td><span style={styles.signalBadge}><AlertTriangle size={12} />{signal.kind}</span></td>
                  <td style={styles.mono}>{signal.sale.receipt_no}</td>
                  <td>{signal.sale.cashier_name || "Unknown"}</td>
                  <td>{new Date(signal.sale.created_at).toLocaleString()}</td>
                  <td>{signal.detail}</td>
                  <td style={{ ...styles.amount, textAlign: "right" }}>{formatMoney(signal.sale.total_cents)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function Metric({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) {
  return <div style={styles.metric}><span style={styles.metricLabel}>{label}</span><strong style={{ ...styles.metricValue, ...(accent ? styles.metricAccent : {}) }}>{value}</strong></div>;
}

const styles: Record<string, React.CSSProperties> = {
  page: { padding: 28, display: "flex", flexDirection: "column", gap: 18, color: "var(--hagon-text-main)" },
  header: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, flexWrap: "wrap" },
  eyebrow: { color: "var(--hagon-text-muted)", fontSize: 11, fontWeight: 800, letterSpacing: "0.06em" },
  title: { marginTop: 5, color: "var(--hagon-text-pure)", fontSize: 26, fontWeight: 800 },
  subtitle: { marginTop: 4, color: "var(--hagon-text-muted)", fontSize: 13 },
  actions: { display: "flex", gap: 8 },
  primaryButton: { display: "inline-flex", alignItems: "center", gap: 7, padding: "9px 13px", borderRadius: 6, background: "var(--hagon-red-dark)", color: "#fff", fontWeight: 700 },
  secondaryButton: { display: "inline-flex", alignItems: "center", gap: 7, padding: "9px 13px", borderRadius: 6, background: "var(--hagon-surface-1)", border: "1px solid var(--hagon-border)", color: "var(--hagon-text-main)", fontWeight: 700 },
  metrics: { display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 12 },
  metric: { padding: "14px 16px", border: "1px solid var(--hagon-border)", borderRadius: 6, background: "var(--hagon-surface-1)", display: "grid", gap: 7 },
  metricLabel: { color: "var(--hagon-text-muted)", fontSize: 10, fontWeight: 800, letterSpacing: "0.05em" },
  metricValue: { color: "var(--hagon-text-pure)", fontSize: 23, fontFamily: "var(--font-mono)" },
  metricAccent: { color: "var(--hagon-red-dark)" },
  aiPanel: { padding: 16, border: "1px solid var(--hagon-border)", borderLeft: "3px solid #b91c1c", background: "var(--hagon-surface-1)", display: "grid", gap: 12 },
  aiPanelHeader: { display: "flex", alignItems: "center", gap: 10 },
  aiIcon: { width: 34, height: 34, display: "grid", placeItems: "center", background: "rgba(185, 28, 28, 0.12)", color: "var(--hagon-red-dark)", borderRadius: 6 },
  sectionTitle: { color: "var(--hagon-text-pure)", fontSize: 15, fontWeight: 800 },
  muted: { color: "var(--hagon-text-muted)", fontSize: 12, lineHeight: 1.5 },
  aiText: { color: "var(--hagon-text-main)", fontSize: 13, whiteSpace: "pre-wrap", lineHeight: 1.6 },
  error: { color: "var(--hagon-red-dark)", background: "rgba(185, 28, 28, 0.08)", border: "1px solid rgba(185, 28, 28, 0.3)", padding: 10, borderRadius: 5, fontSize: 13 },
  errorText: { color: "var(--hagon-red-dark)", fontSize: 12 },
  tablePanel: { border: "1px solid var(--hagon-border)", borderRadius: 6, background: "var(--hagon-surface-0)", overflow: "hidden" },
  tableHeader: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: 16, borderBottom: "1px solid var(--hagon-border)" },
  periodLabel: { padding: "4px 7px", borderRadius: 4, color: "var(--hagon-text-muted)", background: "var(--hagon-surface-2)", fontSize: 10, fontWeight: 800, whiteSpace: "nowrap" },
  empty: { minHeight: 110, display: "flex", alignItems: "center", justifyContent: "center", gap: 8, color: "var(--hagon-text-muted)", fontSize: 13 },
  tableScroll: { overflowX: "auto" },
  table: { width: "100%", borderCollapse: "collapse", fontSize: 12, textAlign: "left" },
  signalBadge: { display: "inline-flex", alignItems: "center", gap: 5, padding: "4px 7px", borderRadius: 4, color: "#92400e", background: "rgba(245, 158, 11, 0.15)", whiteSpace: "nowrap", fontSize: 11, fontWeight: 700 },
  mono: { fontFamily: "var(--font-mono)", whiteSpace: "nowrap" },
  amount: { whiteSpace: "nowrap", fontWeight: 700 },
};