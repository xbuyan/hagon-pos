import React, { useEffect, useState } from "react";
import { TillSession } from "@/types";
import { closeTill, getActiveTill, openTill, recordTillMovement } from "@/api/cashRegister";
import { isAxiosError } from "axios";
import { formatMoney } from "@/hooks/money";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Lock,
  Unlock,
  AlertTriangle,
  X,
} from "lucide-react";

function getErrorMessage(error: unknown): string {
  if (isAxiosError<{ error?: string }>(error)) {
    return error.response?.data?.error || error.message;
  }
  return error instanceof Error ? error.message : "Cash register action failed.";
}

export default function CashRegister() {
  const [activeSession, setActiveSession] = useState<TillSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Modals
  const [showOpenModal, setShowOpenModal] = useState(false);
  const [showCloseModal, setShowCloseModal] = useState(false);
  const [showMovementModal, setShowMovementModal] = useState(false);
  const [movementType, setMovementType] = useState<"CASH_IN" | "CASH_OUT" | "PETTY_CASH" | "CASH_DROP">("CASH_IN");

  // Inputs
  const [floatStr, setFloatStr] = useState("5000");
  const [movementAmountStr, setMovementAmountStr] = useState("");
  const [movementReason, setMovementReason] = useState("");
  const [countedCashStr, setCountedCashStr] = useState("");
  const [closeNotes, setCloseNotes] = useState("");

  useEffect(() => {
    void loadSession();
  }, []);

  async function loadSession() {
    setLoading(true);
    try {
      setError(null);
      setActiveSession(await getActiveTill());
    } catch (loadError) {
      setError(getErrorMessage(loadError));
    } finally {
      setLoading(false);
    }
  }

  const handleOpenTill = async (e: React.FormEvent) => {
    e.preventDefault();
    const float = Number(floatStr);
    if (!Number.isFinite(float) || float < 0) {
      setError("Opening float must be a non-negative amount.");
      return;
    }
    setSaving(true);
    try {
      setError(null);
      const session = await openTill(Math.round(float * 100));
      setActiveSession(session);
      setShowOpenModal(false);
    } catch (openError) {
      setError(getErrorMessage(openError));
    } finally {
      setSaving(false);
    }
  };

  const handleCashMovementSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(movementAmountStr);
    if (!Number.isFinite(amount) || amount <= 0 || !movementReason.trim()) {
      setError("Enter a positive amount and reason for this movement.");
      return;
    }
    setSaving(true);
    try {
      setError(null);
      const updated = await recordTillMovement(movementType, Math.round(amount * 100), movementReason.trim());
      setActiveSession(updated);
      setMovementAmountStr("");
      setMovementReason("");
      setShowMovementModal(false);
    } catch (movementError) {
      setError(getErrorMessage(movementError));
    } finally {
      setSaving(false);
    }
  };

  const handleCloseTill = async (e: React.FormEvent) => {
    e.preventDefault();
    const counted = Number(countedCashStr);
    if (!activeSession || !Number.isFinite(counted) || counted < 0) {
      setError("Enter a non-negative physical cash count.");
      return;
    }
    setSaving(true);
    try {
      setError(null);
      await closeTill(activeSession.id, Math.round(counted * 100), closeNotes);
      setActiveSession(null);
      setShowCloseModal(false);
      setCountedCashStr("");
      setCloseNotes("");
    } catch (closeError) {
      setError(getErrorMessage(closeError));
    } finally {
      setSaving(false);
    }
  };

  const expectedCents = activeSession ? activeSession.expected_cash_cents : 0;
  const countedCents = countedCashStr ? Math.round(parseFloat(countedCashStr) * 100) : 0;
  const varianceCents = countedCents - expectedCents;

  return (
    <div style={styles.container}>
      {/* Header */}
      <div style={styles.topHeader}>
        <div>
          <h1 style={styles.pageTitle}>Cash Register &amp; Till Management</h1>
          <div style={styles.pageSubtitle}>
            Cash drawer audit, opening float control, petty cash drops, and end-of-day reconciliation
          </div>
        </div>

        <div style={styles.headerActions}>
          {!activeSession ? (
            <button
              style={styles.btnPrimary}
              onClick={() => setShowOpenModal(true)}
            >
              <Unlock size={16} />
              <span>Open Cash Till</span>
            </button>
          ) : (
            <button
              style={styles.btnCloseTill}
              onClick={() => {
                setCountedCashStr(String(activeSession.expected_cash_cents / 100));
                setShowCloseModal(true);
              }}
            >
              <Lock size={16} />
              <span>Close Till &amp; Count Cash</span>
            </button>
          )}
        </div>
      </div>
      {error && <div role="alert" style={styles.errorBanner}>{error}</div>}

      {/* Till Status Banner */}
      {loading ? (
        <div style={styles.closedBanner}>Loading server cash-register session…</div>
      ) : !activeSession ? (
        <div style={styles.closedBanner}>
          <AlertTriangle size={24} color="#f59e0b" />
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 800, fontSize: 16, color: "var(--hagon-text-pure)" }}>
              Cash Till Register is Currently Closed
            </div>
            <div style={{ color: "var(--hagon-text-muted)", fontSize: 13, marginTop: 2 }}>
              Open a new shift session with an opening cash float to begin recording drawer cash sales.
            </div>
          </div>
          <button style={styles.btnPrimary} onClick={() => setShowOpenModal(true)}>
            Open Shift Till
          </button>
        </div>
      ) : (
        <>
          {/* Active Session KPI Cards */}
          <div style={styles.kpiGrid}>
            <div style={styles.kpiCard}>
              <div style={styles.kpiLabel}>EXPECTED DRAWER CASH</div>
              <div style={styles.kpiValueHighlight}>
                {formatMoney(activeSession.expected_cash_cents)}
              </div>
              <div style={styles.kpiSub}>System calculated balance</div>
            </div>

            <div style={styles.kpiCard}>
              <div style={styles.kpiLabel}>OPENING FLOAT</div>
              <div style={styles.kpiValue}>
                {formatMoney(activeSession.opening_float_cents)}
              </div>
              <div style={styles.kpiSub}>Shift start deposit</div>
            </div>

            <div style={styles.kpiCard}>
              <div style={styles.kpiLabel}>CASH SALES TODAY</div>
              <div style={{ ...styles.kpiValue, color: "#10b981" }}>
                {formatMoney(activeSession.cash_sales_cents)}
              </div>
              <div style={styles.kpiSub}>Received from retail checkout</div>
            </div>

            <div style={styles.kpiCard}>
              <div style={styles.kpiLabel}>CASH DROPS / OUT</div>
              <div style={{ ...styles.kpiValue, color: "#ef4444" }}>
                {formatMoney(activeSession.cash_out_cents)}
              </div>
              <div style={styles.kpiSub}>Petty cash &amp; safe drops</div>
            </div>
          </div>

          {/* Quick Drawer Actions Bar */}
          <div style={styles.quickBar}>
            <span style={{ fontSize: 12, fontWeight: 700, color: "var(--hagon-text-muted)" }}>QUICK DRAWER ACTIONS:</span>
            <div style={{ display: "flex", gap: 10 }}>
              <button
                style={styles.actionPillIn}
                onClick={() => {
                  setMovementType("CASH_IN");
                  setShowMovementModal(true);
                }}
              >
                <ArrowDownLeft size={14} />
                <span>Cash In / Deposit</span>
              </button>

              <button
                style={styles.actionPillOut}
                onClick={() => {
                  setMovementType("PETTY_CASH");
                  setShowMovementModal(true);
                }}
              >
                <ArrowUpRight size={14} />
                <span>Petty Cash Expense</span>
              </button>

              <button
                style={styles.actionPillDrop}
                onClick={() => {
                  setMovementType("CASH_DROP");
                  setShowMovementModal(true);
                }}
              >
                <Lock size={14} />
                <span>Safe Cash Drop</span>
              </button>
            </div>
          </div>

          {/* Drawer Movements Ledger Table */}
          <div style={styles.tableCard}>
            <div style={styles.tableCardHeader}>
              <div style={{ fontWeight: 800, fontSize: 15, color: "var(--hagon-text-pure)" }}>
                Active Till Cash Movements Log
              </div>
              <div style={{ fontSize: 12, color: "var(--hagon-text-muted)" }}>
                Shift opened at {new Date(activeSession.opened_at).toLocaleTimeString()} by {activeSession.cashier_name}
              </div>
            </div>

            <table style={styles.table}>
              <thead>
                <tr style={styles.tableHeadRow}>
                  <th style={styles.th}>Timestamp</th>
                  <th style={styles.th}>Type</th>
                  <th style={styles.th}>Description / Reason</th>
                  <th style={styles.th}>Authorized By</th>
                  <th style={{ ...styles.th, textAlign: "right" }}>Amount (KES)</th>
                </tr>
              </thead>
              <tbody>
                {activeSession.movements.map((m) => {
                  const isIn = m.type === "CASH_IN" || m.type === "OPENING_FLOAT";
                  return (
                    <tr key={m.id} style={styles.tableRow}>
                      <td style={styles.td}>
                        {new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      </td>
                      <td style={styles.td}>
                        <span
                          style={{
                            ...styles.moveTypeBadge,
                            backgroundColor: isIn ? "rgba(16, 185, 129, 0.12)" : "rgba(220, 38, 38, 0.15)",
                            color: isIn ? "#34d399" : "#f87171",
                          }}
                        >
                          {m.type.replace("_", " ")}
                        </span>
                      </td>
                      <td style={{ ...styles.td, color: "var(--hagon-text-pure)", fontWeight: 600 }}>
                        {m.reason}
                      </td>
                      <td style={styles.td}>{m.created_by}</td>
                      <td style={{ ...styles.td, textAlign: "right", fontWeight: 800, color: isIn ? "#34d399" : "#f87171" }}>
                        {isIn ? "+" : "-"}{formatMoney(m.amount_cents)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* OPEN TILL MODAL */}
      {showOpenModal && (
        <div className="modal-overlay">
          <div style={styles.modalBox}>
            <div style={styles.modalHeader}>
              <div style={{ fontWeight: 800, fontSize: 16 }}>Open Cash Register Shift</div>
              <button style={styles.closeBtn} onClick={() => setShowOpenModal(false)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleOpenTill} style={styles.modalBody}>
              <div>
                <label style={styles.fieldLabel}>Opening Cash Float (KES)</label>
                <input
                  type="number"
                  style={styles.inputLarge}
                  value={floatStr}
                  onChange={(e) => setFloatStr(e.target.value)}
                  autoFocus
                  required
                />
                <span style={styles.helpText}>Physical count of change bills in the drawer</span>
              </div>

              <div style={styles.modalFooter}>
                <button
                  type="button"
                  style={styles.btnSecondary}
                  onClick={() => setShowOpenModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" style={styles.btnPrimary} disabled={saving}>
                  {saving ? "Opening…" : "Confirm &amp; Open Drawer"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CASH MOVEMENT MODAL */}
      {showMovementModal && (
        <div className="modal-overlay">
          <div style={styles.modalBox}>
            <div style={styles.modalHeader}>
              <div style={{ fontWeight: 800, fontSize: 16 }}>
                Record {movementType.replace("_", " ")}
              </div>
              <button style={styles.closeBtn} onClick={() => setShowMovementModal(false)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleCashMovementSubmit} style={styles.modalBody}>
              <div>
                <label style={styles.fieldLabel}>Amount (KES)</label>
                <input
                  type="number"
                  step="0.01"
                  style={styles.inputLarge}
                  placeholder="0.00"
                  value={movementAmountStr}
                  onChange={(e) => setMovementAmountStr(e.target.value)}
                  autoFocus
                  required
                />
              </div>

              <div>
                <label style={styles.fieldLabel}>Reason / Reference</label>
                <input
                  style={styles.input}
                  placeholder="e.g. Bank delivery, Store cleaning supplies..."
                  value={movementReason}
                  onChange={(e) => setMovementReason(e.target.value)}
                  required
                />
              </div>

              <div style={styles.modalFooter}>
                <button
                  type="button"
                  style={styles.btnSecondary}
                  onClick={() => setShowMovementModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" style={styles.btnPrimary} disabled={saving}>
                  {saving ? "Saving…" : "Commit Drawer Movement"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CLOSE TILL & COUNT CASH MODAL */}
      {showCloseModal && activeSession && (
        <div className="modal-overlay">
          <div style={{ ...styles.modalBox, maxWidth: 520 }}>
            <div style={styles.modalHeader}>
              <div>
                <div style={{ fontWeight: 800, fontSize: 16 }}>Close Till Shift &amp; Reconcile</div>
                <div style={{ fontSize: 11, color: "var(--hagon-text-muted)" }}>Count actual physical cash in drawer</div>
              </div>
              <button style={styles.closeBtn} onClick={() => setShowCloseModal(false)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleCloseTill} style={styles.modalBody}>
              <div style={styles.reconcileBox}>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ color: "var(--hagon-text-muted)" }}>Expected Drawer Cash:</span>
                  <strong style={{ color: "var(--hagon-text-pure)", fontFamily: "'JetBrains Mono', monospace" }}>
                    {formatMoney(expectedCents)}
                  </strong>
                </div>

                <div style={{ marginTop: 12 }}>
                  <label style={styles.fieldLabel}>Counted Physical Cash (KES)</label>
                  <input
                    type="number"
                    step="0.01"
                    style={styles.inputLarge}
                    value={countedCashStr}
                    onChange={(e) => setCountedCashStr(e.target.value)}
                    required
                  />
                </div>

                {countedCashStr && (
                  <div
                    style={{
                      ...styles.varianceBar,
                      backgroundColor: varianceCents === 0 ? "rgba(16, 185, 129, 0.15)" : varianceCents > 0 ? "rgba(59, 130, 246, 0.15)" : "rgba(220, 38, 38, 0.15)",
                      color: varianceCents === 0 ? "#34d399" : varianceCents > 0 ? "#60a5fa" : "#f87171",
                    }}
                  >
                    <span>{varianceCents === 0 ? "Balanced (No Variance):" : varianceCents > 0 ? "Drawer Overage (+):" : "Drawer Shortage (-):"}</span>
                    <strong>{formatMoney(Math.abs(varianceCents))}</strong>
                  </div>
                )}
              </div>

              <div>
                <label style={styles.fieldLabel}>Supervisor Closing Notes</label>
                <input
                  style={styles.input}
                  placeholder="e.g. End of shift balance verified"
                  value={closeNotes}
                  onChange={(e) => setCloseNotes(e.target.value)}
                />
              </div>

              <div style={styles.modalFooter}>
                <button
                  type="button"
                  style={styles.btnSecondary}
                  onClick={() => setShowCloseModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" style={styles.btnPrimary} disabled={saving}>
                  {saving ? "Closing…" : "Finalize &amp; Close Shift"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    padding: "24px 32px",
    display: "flex",
    flexDirection: "column",
    gap: 20,
  },
  errorBanner: {
    color: "#fca5a5",
    backgroundColor: "rgba(239, 68, 68, 0.12)",
    border: "1px solid rgba(239, 68, 68, 0.3)",
    borderRadius: 8,
    padding: "10px 14px",
    fontSize: 13,
  },
  topHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  },
  pageTitle: {
    fontSize: 22,
    fontWeight: 900,
    color: "var(--hagon-text-pure)",
  },
  pageSubtitle: {
    fontSize: 13,
    color: "var(--hagon-text-muted)",
    marginTop: 2,
  },
  headerActions: {
    display: "flex",
    gap: 10,
  },
  btnPrimary: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    backgroundColor: "var(--hagon-red)",
    color: "var(--hagon-text-pure)",
    padding: "10px 18px",
    borderRadius: 8,
    fontSize: 13,
    fontWeight: 700,
    boxShadow: "0 4px 14px rgba(220, 38, 38, 0.4)",
  },
  btnCloseTill: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    backgroundColor: "var(--hagon-surface-2)",
    border: "1px solid #dc2626",
    color: "#ef4444",
    padding: "10px 16px",
    borderRadius: 8,
    fontSize: 13,
    fontWeight: 700,
  },
  btnSecondary: {
    backgroundColor: "var(--hagon-surface-2)",
    color: "var(--hagon-text-main)",
    padding: "9px 16px",
    borderRadius: 8,
    fontSize: 13,
  },
  closedBanner: {
    backgroundColor: "var(--hagon-surface-1)",
    border: "1px solid rgba(245, 158, 11, 0.35)",
    borderRadius: 12,
    padding: "20px 24px",
    display: "flex",
    alignItems: "center",
    gap: 18,
  },
  kpiGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(4, 1fr)",
    gap: 16,
  },
  kpiCard: {
    backgroundColor: "var(--hagon-surface-1)",
    border: "1px solid var(--hagon-border)",
    borderRadius: 12,
    padding: "18px 20px",
    display: "flex",
    flexDirection: "column",
    gap: 4,
  },
  kpiLabel: {
    fontSize: 11,
    fontWeight: 800,
    color: "var(--hagon-text-dark)",
    letterSpacing: "0.06em",
  },
  kpiValue: {
    fontSize: 22,
    fontWeight: 900,
    color: "var(--hagon-text-pure)",
    fontFamily: "'JetBrains Mono', monospace",
  },
  kpiValueHighlight: {
    fontSize: 24,
    fontWeight: 900,
    color: "var(--hagon-red)",
    fontFamily: "'JetBrains Mono', monospace",
  },
  kpiSub: {
    fontSize: 11.5,
    color: "var(--hagon-text-muted)",
  },
  quickBar: {
    backgroundColor: "var(--hagon-surface-1)",
    border: "1px solid var(--hagon-border)",
    borderRadius: 10,
    padding: "12px 18px",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  },
  actionPillIn: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(16, 185, 129, 0.12)",
    border: "1px solid rgba(16, 185, 129, 0.3)",
    color: "#34d399",
    padding: "6px 12px",
    borderRadius: 6,
    fontSize: 12,
    fontWeight: 700,
  },
  actionPillOut: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(245, 158, 11, 0.12)",
    border: "1px solid rgba(245, 158, 11, 0.3)",
    color: "#fbbf24",
    padding: "6px 12px",
    borderRadius: 6,
    fontSize: 12,
    fontWeight: 700,
  },
  actionPillDrop: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(220, 38, 38, 0.15)",
    border: "1px solid rgba(220, 38, 38, 0.35)",
    color: "#ef4444",
    padding: "6px 12px",
    borderRadius: 6,
    fontSize: 12,
    fontWeight: 700,
  },
  tableCard: {
    backgroundColor: "var(--hagon-surface-1)",
    border: "1px solid var(--hagon-border)",
    borderRadius: 12,
    overflow: "hidden",
  },
  tableCardHeader: {
    padding: "16px 20px",
    backgroundColor: "var(--hagon-surface-1)",
    borderBottom: "1px solid var(--hagon-border)",
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    fontSize: 13,
  },
  tableHeadRow: {
    backgroundColor: "var(--hagon-surface-2)",
    borderBottom: "1px solid var(--hagon-border)",
  },
  th: {
    textAlign: "left",
    padding: "12px 16px",
    color: "var(--hagon-text-muted)",
    fontSize: 11.5,
    fontWeight: 700,
  },
  tableRow: {
    borderBottom: "1px solid var(--hagon-border)",
  },
  td: {
    padding: "12px 16px",
    color: "var(--hagon-text-main)",
  },
  moveTypeBadge: {
    display: "inline-block",
    padding: "3px 8px",
    borderRadius: 4,
    fontSize: 10.5,
    fontWeight: 800,
  },
  modalBox: {
    backgroundColor: "var(--hagon-surface-0)",
    border: "1px solid var(--hagon-border)",
    borderRadius: 16,
    width: "100%",
    maxWidth: 440,
    overflow: "hidden",
  },
  modalHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "16px 20px",
    backgroundColor: "var(--hagon-surface-1)",
    borderBottom: "1px solid var(--hagon-border)",
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 6,
    backgroundColor: "var(--hagon-surface-2)",
    color: "var(--hagon-text-muted)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  modalBody: {
    padding: 20,
    display: "flex",
    flexDirection: "column",
    gap: 14,
  },
  fieldLabel: {
    display: "block",
    fontSize: 11.5,
    fontWeight: 700,
    color: "var(--hagon-text-muted)",
    marginBottom: 6,
  },
  inputLarge: {
    backgroundColor: "var(--hagon-surface-1)",
    border: "1px solid #dc2626",
    borderRadius: 8,
    padding: "12px 14px",
    color: "var(--hagon-text-pure)",
    fontSize: 18,
    fontWeight: 800,
    fontFamily: "'JetBrains Mono', monospace",
    outline: "none",
    width: "100%",
    boxSizing: "border-box",
  },
  input: {
    backgroundColor: "var(--hagon-surface-1)",
    border: "1px solid var(--hagon-border)",
    borderRadius: 8,
    padding: "10px 12px",
    color: "var(--hagon-text-pure)",
    fontSize: 13,
    outline: "none",
    width: "100%",
    boxSizing: "border-box",
  },
  helpText: {
    fontSize: 11,
    color: "var(--hagon-text-dark)",
    marginTop: 4,
    display: "block",
  },
  reconcileBox: {
    backgroundColor: "var(--hagon-surface-1)",
    padding: 14,
    borderRadius: 10,
    border: "1px solid var(--hagon-border)",
  },
  varianceBar: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "10px 12px",
    borderRadius: 6,
    marginTop: 10,
    fontSize: 13,
  },
  modalFooter: {
    display: "flex",
    justifyContent: "flex-end",
    gap: 10,
    marginTop: 8,
  },
};
