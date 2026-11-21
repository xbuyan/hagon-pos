import React, { useEffect, useState } from "react";
import { SyncQueueItem, Sale } from "@/types";
import { DataService } from "@/api/dataService";
import { OfflineEngine } from "@/api/offlineEngine";
import { syncPendingOperations } from "@/api/syncService";
import { formatMoney } from "@/hooks/money";
import {
  RotateCw,
  Trash2,
} from "lucide-react";

export default function Reconciliation() {
  const [queue, setQueue] = useState<SyncQueueItem[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState("");

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    setQueue(await OfflineEngine.getSyncQueueDurable());
    DataService.getSales().then(setSales);
  }

  const handleProcessSync = async () => {
    setSyncing(true);
    setSyncMessage("");
    try {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setSyncMessage("Cannot reconcile while offline. Check your connection and try again.");
        return;
      }

      const result = await syncPendingOperations({ retryFailed: true });
      const attemptedOperationIds = new Set(
        queue
          .filter((item) => item.status === "PENDING" || item.status === "UPLOADING" || item.status === "FAILED")
          .map((item) => item.operation_id),
      );
      await loadData();
      const updatedQueue = await OfflineEngine.getSyncQueueDurable();
      const failedDetails = updatedQueue
        .filter((item) => attemptedOperationIds.has(item.operation_id) && item.status !== "SYNCED")
        .slice(0, 3)
        .map((item) => `${item.entity_type}: ${item.last_error || item.status.toLowerCase()}`);
      const summary = `Synced ${result.synced}; failed ${result.failed}; conflicts ${result.conflicts}.`;
      setSyncMessage(failedDetails.length > 0 ? `${summary} ${failedDetails.join(" | ")}` : summary);
    } catch (error) {
      const response = (error as { response?: { status?: number; data?: { error?: string; message?: string } } }).response;
      const detail = response?.data?.error || response?.data?.message
        || (error instanceof Error ? error.message : "Unknown synchronization error.");
      setSyncMessage(`Reconciliation could not complete${response?.status ? ` (HTTP ${response.status})` : ""}: ${detail}`);
    } finally {
      setSyncing(false);
    }
  };

  const handleClearSynced = async () => {
    await OfflineEngine.clearSyncedQueue();
    await loadData();
  };

  const pending = queue.filter((q) => q.status === "PENDING" || q.status === "UPLOADING" || q.status === "FAILED");
  const synced = queue.filter((q) => q.status === "SYNCED");
  const failed = queue.filter((q) => q.status === "FAILED" || q.status === "CONFLICT");

  // Reconciliation arithmetic
  const completedSales = sales.filter((s) => s.status === "completed");
  const totalSalesRevenue = completedSales.reduce((s, it) => s + it.total_cents, 0);

  const cashSales = completedSales
    .filter((s) => s.payment_method === "cash")
    .reduce((s, it) => s + it.total_cents, 0);

  const mpesaSales = completedSales
    .filter((s) => s.payment_method === "mpesa")
    .reduce((s, it) => s + it.total_cents, 0);

  const cardSales = completedSales
    .filter((s) => s.payment_method === "card")
    .reduce((s, it) => s + it.total_cents, 0);

  return (
    <div style={styles.container}>
      {/* Header */}
      <div style={styles.topHeader}>
        <div>
          <h1 style={styles.pageTitle}>Reconciliation</h1>
          <div style={styles.pageSubtitle}>
            Review payment totals and send offline activity to the server.
          </div>
        </div>

        <div style={styles.headerActions}>
          {synced.length > 0 && (
            <button style={styles.btnClear} onClick={() => void handleClearSynced()}>
              <Trash2 size={14} /> Clear Synced Logs
            </button>
          )}

          <button
            style={styles.btnPrimary}
            disabled={syncing || pending.length === 0}
            onClick={() => void handleProcessSync()}
          >
            <RotateCw size={15} className={syncing ? "animate-spin" : ""} />
            <span>{syncing ? "Syncing records..." : `Sync ${pending.length} pending ${pending.length === 1 ? "record" : "records"}`}</span>
          </button>
        </div>
      </div>
      {syncMessage && <div role="status" style={styles.syncMessage}>{syncMessage}</div>}

      {/* KPI Cards */}
      <div style={styles.kpiGrid}>
        <div style={styles.kpiCard}>
          <div style={styles.kpiLabel}>Waiting to sync</div>
          <div style={{ ...styles.kpiValue, color: pending.length > 0 ? "#f59e0b" : "#10b981" }}>
            {pending.length}
          </div>
          <div style={styles.kpiSub}>Saved on this terminal</div>
        </div>

        <div style={styles.kpiCard}>
          <div style={styles.kpiLabel}>Synced successfully</div>
          <div style={{ ...styles.kpiValue, color: "#10b981" }}>
            {synced.length}
          </div>
          <div style={styles.kpiSub}>Records confirmed by the server</div>
        </div>

        <div style={styles.kpiCard}>
          <div style={styles.kpiLabel}>Completed sales</div>
          <div style={styles.kpiValue}>{formatMoney(totalSalesRevenue)}</div>
          <div style={styles.kpiSub}>Across all payment methods</div>
        </div>

        <div style={styles.kpiCard}>
          <div style={styles.kpiLabel}>Needs attention</div>
          <div style={{ ...styles.kpiValue, color: failed.length > 0 ? "#dc2626" : "#71717a" }}>
            {failed.length}
          </div>
          <div style={styles.kpiSub}>Failed uploads and conflicts</div>
        </div>
      </div>

      {/* Settlement Breakdown Table */}
      <div style={styles.panelCard}>
        <div style={styles.panelHeader}>
          <div style={{ fontWeight: 800, fontSize: 16, color: "#ffffff" }}>
            Payment totals
          </div>
          <div style={{ fontSize: 12, color: "#a1a1aa" }}>
            POS totals by payment method. Provider statements are not connected, so settlements cannot be compared here yet.
          </div>
        </div>

        <table style={styles.table}>
          <thead>
            <tr style={styles.tableHeadRow}>
              <th style={styles.th}>Payment Channel</th>
              <th style={{ ...styles.th, textAlign: "right" }}>POS Ledger Total</th>
              <th style={{ ...styles.th, textAlign: "right" }}>Provider total</th>
              <th style={{ ...styles.th, textAlign: "center" }}>Status</th>
            </tr>
          </thead>
          <tbody>
            <tr style={styles.tableRow}>
              <td style={{ ...styles.td, fontWeight: 700, color: "#ffffff" }}>Cash Register Till</td>
              <td style={{ ...styles.td, textAlign: "right", fontFamily: "'JetBrains Mono', monospace" }}>
                {formatMoney(cashSales)}
              </td>
              <td style={{ ...styles.td, textAlign: "right", color: "#a1a1aa" }}>
                Not connected
              </td>
              <td style={{ ...styles.td, textAlign: "center" }}>
                <span style={styles.uncomparedTag}>Not compared</span>
              </td>
            </tr>

            <tr style={styles.tableRow}>
              <td style={{ ...styles.td, fontWeight: 700, color: "#ffffff" }}>M-Pesa Mobile Settlement</td>
              <td style={{ ...styles.td, textAlign: "right", fontFamily: "'JetBrains Mono', monospace" }}>
                {formatMoney(mpesaSales)}
              </td>
              <td style={{ ...styles.td, textAlign: "right", color: "#a1a1aa" }}>
                Not connected
              </td>
              <td style={{ ...styles.td, textAlign: "center" }}>
                <span style={styles.uncomparedTag}>Not compared</span>
              </td>
            </tr>

            <tr style={styles.tableRow}>
              <td style={{ ...styles.td, fontWeight: 700, color: "#ffffff" }}>Card Terminal (Visa / MC)</td>
              <td style={{ ...styles.td, textAlign: "right", fontFamily: "'JetBrains Mono', monospace" }}>
                {formatMoney(cardSales)}
              </td>
              <td style={{ ...styles.td, textAlign: "right", color: "#a1a1aa" }}>
                Not connected
              </td>
              <td style={{ ...styles.td, textAlign: "center" }}>
                <span style={styles.uncomparedTag}>Not compared</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Offline Sync Queue Details */}
      <div style={styles.panelCard}>
        <div style={styles.panelHeader}>
          <div style={{ fontWeight: 800, fontSize: 16, color: "#ffffff" }}>
            Offline activity
          </div>
          <div style={{ fontSize: 12, color: "#a1a1aa" }}>
            Waiting uploads from terminal {OfflineEngine.getTerminalId()}
          </div>
        </div>

        {queue.length === 0 ? (
          <div style={{ padding: 40, textAlign: "center", color: "#71717a" }}>
            No operations currently queued in offline storage.
          </div>
        ) : (
          <table style={styles.table}>
            <thead>
              <tr style={styles.tableHeadRow}>
                <th style={styles.th}>Operation ID</th>
                <th style={styles.th}>Entity Type</th>
                <th style={styles.th}>Idempotency Key</th>
                <th style={styles.th}>Queued At</th>
                <th style={{ ...styles.th, textAlign: "center" }}>Attempts</th>
                <th style={{ ...styles.th, textAlign: "center" }}>Sync State</th>
                <th style={styles.th}>Details</th>
              </tr>
            </thead>
            <tbody>
              {queue.map((item) => {
                const isSynced = item.status === "SYNCED";
                return (
                  <tr key={item.operation_id} style={styles.tableRow}>
                    <td style={{ ...styles.td, fontFamily: "'JetBrains Mono', monospace", fontSize: 12 }}>
                      {item.operation_id}
                    </td>
                    <td style={styles.td}>
                      <span style={styles.entityBadge}>{item.entity_type}</span>
                    </td>
                    <td style={{ ...styles.td, fontFamily: "'JetBrains Mono', monospace", color: "#ffffff" }}>
                      {item.idempotency_key}
                    </td>
                    <td style={styles.td}>
                      {new Date(item.created_at).toLocaleTimeString()}
                    </td>
                    <td style={{ ...styles.td, textAlign: "center" }}>{item.attempts}</td>
                    <td style={{ ...styles.td, textAlign: "center" }}>
                      {isSynced ? <span style={styles.matchedTag}>SYNCED</span> :
                        item.status === "CONFLICT" ? <span style={styles.conflictTag}>CONFLICT</span> :
                        item.status === "FAILED" ? <span style={styles.conflictTag}>FAILED</span> :
                        <span style={styles.pendingTag}>{item.status}</span>}
                    </td>
                    <td style={styles.td}>{item.last_error || "-"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    padding: "24px 32px",
    display: "flex",
    flexDirection: "column",
    gap: 20,
    minHeight: "100%",
    background: "linear-gradient(180deg, #2a1418 0, #1a1113 380px, #130f11 100%)",
  },
  topHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  },
  pageTitle: {
    fontSize: 24,
    fontWeight: 750,
    color: "#ffffff",
  },
  pageSubtitle: {
    fontSize: 13,
    color: "#c5aeb1",
    marginTop: 2,
  },
  headerActions: {
    display: "flex",
    gap: 10,
  },
  btnPrimary: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#b42332",
    color: "#fff",
    padding: "10px 16px",
    borderRadius: 9,
    fontSize: 13,
    fontWeight: 700,
    boxShadow: "0 5px 16px rgba(180, 35, 50, 0.25)",
    cursor: "pointer",
  },
  btnClear: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#24171a",
    color: "#e5d6d8",
    padding: "9px 14px",
    borderRadius: 9,
    fontSize: 13,
    cursor: "pointer",
  },
  syncMessage: { padding: "10px 13px", border: "1px solid #593038", borderRadius: 8, background: "#241519", color: "#f0dfe1", fontSize: 12.5 },
  conflictTag: { backgroundColor: "rgba(239, 68, 68, 0.15)", color: "#fca5a5", padding: "4px 8px", borderRadius: 4, fontSize: 10, fontWeight: 800 },
  uncomparedTag: { backgroundColor: "#2b2022", color: "#d2bfc2", padding: "4px 8px", borderRadius: 6, fontSize: 10.5, fontWeight: 650 },
  kpiGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(4, 1fr)",
    gap: 16,
  },
  kpiCard: {
    backgroundColor: "#211619",
    border: "1px solid #42252b",
    borderRadius: 12,
    padding: "18px 20px",
    display: "flex",
    flexDirection: "column",
    gap: 4,
  },
  kpiLabel: {
    fontSize: 11,
    fontWeight: 800,
    color: "#c3a9ad",
    letterSpacing: "0.01em",
    textTransform: "none",
  },
  kpiValue: {
    fontSize: 22,
    fontWeight: 900,
    color: "#ffffff",
    fontFamily: "'JetBrains Mono', monospace",
  },
  kpiSub: {
    fontSize: 11.5,
    color: "#bea9ac",
  },
  panelCard: {
    backgroundColor: "#1b1315",
    border: "1px solid #42252b",
    borderRadius: 12,
    overflow: "hidden",
  },
  panelHeader: {
    padding: "16px 20px",
    backgroundColor: "#27171b",
    borderBottom: "1px solid #42252b",
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    fontSize: 13,
  },
  tableHeadRow: {
    backgroundColor: "#211619",
    borderBottom: "1px solid #42252b",
  },
  th: {
    textAlign: "left",
    padding: "12px 16px",
    color: "#c3a9ad",
    fontSize: 11.5,
    fontWeight: 700,
  },
  tableRow: {
    borderBottom: "1px solid #322126",
  },
  td: {
    padding: "12px 16px",
    color: "#eadfe0",
  },
  matchedTag: {
    display: "inline-block",
    backgroundColor: "rgba(16, 185, 129, 0.12)",
    color: "#5bd6a3",
    padding: "3px 8px",
    borderRadius: 4,
    fontSize: 10.5,
    fontWeight: 800,
  },
  pendingTag: {
    display: "inline-block",
    backgroundColor: "rgba(245, 158, 11, 0.12)",
    color: "#fbbf24",
    padding: "3px 8px",
    borderRadius: 4,
    fontSize: 10.5,
    fontWeight: 800,
  },
  entityBadge: {
    backgroundColor: "#2a1b1f",
    color: "#f4e9ea",
    padding: "2px 8px",
    borderRadius: 4,
    fontSize: 11,
    fontWeight: 700,
  },
};
