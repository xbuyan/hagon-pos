import { SyncQueueItem, TillSession, CashMovement, GoodsReceivedNote } from "@/types";

const K_QUEUE = "hagon_sync_queue";
const K_DEVICE_ID = "hagon_device_id";
const K_TERMINAL_ID = "hagon_terminal_id";
const K_LOCAL_SEQ = "hagon_local_sequence";
const K_TILL_SESSION = "hagon_active_till";
const K_TILL_HISTORY = "hagon_till_history";
const K_GRN_LIST = "hagon_grn_records";

export const OfflineEngine = {
  getDeviceId(): string {
    let id = localStorage.getItem(K_DEVICE_ID);
    if (!id) {
      id = `DEV-01`;
      localStorage.setItem(K_DEVICE_ID, id);
    }
    return id;
  },

  getTerminalId(): string {
    let id = localStorage.getItem(K_TERMINAL_ID);
    if (!id) {
      id = `TILL-01`;
      localStorage.setItem(K_TERMINAL_ID, id);
    }
    return id;
  },

  getNextSequence(): number {
    const cur = parseInt(localStorage.getItem(K_LOCAL_SEQ) || "1000", 10);
    const next = cur + 1;
    localStorage.setItem(K_LOCAL_SEQ, String(next));
    return next;
  },

  generateIdempotencyKey(type: string): string {
    const seq = this.getNextSequence();
    return `${this.getDeviceId()}:${type}:${String(seq).padStart(8, "0")}`;
  },

  // --------------------------------------------------------------------------
  // SYNC QUEUE MANAGEMENT
  // --------------------------------------------------------------------------
  getSyncQueue(): SyncQueueItem[] {
    try {
      const raw = localStorage.getItem(K_QUEUE);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  },

  saveSyncQueue(queue: SyncQueueItem[]): void {
    localStorage.setItem(K_QUEUE, JSON.stringify(queue));
  },

  enqueue(
    entityType: "SALE" | "GRN" | "RETURN" | "STOCK_ADJUST" | "TILL_MOVE",
    entityId: string,
    payload: any,
    idempotencyKey?: string
  ): SyncQueueItem {
    const key = idempotencyKey || this.generateIdempotencyKey(entityType);
    const item: SyncQueueItem = {
      operation_id: `op-${Date.now()}-${Math.random().toString(36).substring(6)}`,
      device_id: this.getDeviceId(),
      entity_type: entityType,
      entity_id: entityId,
      idempotency_key: key,
      payload,
      created_at: new Date().toISOString(),
      attempts: 0,
      status: "PENDING",
    };

    const queue = this.getSyncQueue();
    queue.push(item);
    this.saveSyncQueue(queue);
    return item;
  },

  getPendingCount(): { sales: number; grns: number; total: number } {
    const queue = this.getSyncQueue();
    const pending = queue.filter((q) => q.status === "PENDING" || q.status === "FAILED");
    const sales = pending.filter((q) => q.entity_type === "SALE").length;
    const grns = pending.filter((q) => q.entity_type === "GRN").length;
    return { sales, grns, total: pending.length };
  },

  markItemStatus(operationId: string, status: SyncQueueItem["status"], error?: string): void {
    const queue = this.getSyncQueue();
    const updated = queue.map((item) => {
      if (item.operation_id === operationId) {
        return {
          ...item,
          status,
          attempts: item.attempts + 1,
          last_error: error || item.last_error,
        };
      }
      return item;
    });
    this.saveSyncQueue(updated);
  },

  clearSyncedQueue(): void {
    const queue = this.getSyncQueue();
    this.saveSyncQueue(queue.filter((q) => q.status !== "SYNCED"));
  },

  // --------------------------------------------------------------------------
  // GRN LOCAL REPOSITORY (OFFLINE-FIRST)
  // --------------------------------------------------------------------------
  getGRNs(): GoodsReceivedNote[] {
    try {
      const raw = localStorage.getItem(K_GRN_LIST);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  },

  saveGRN(grn: GoodsReceivedNote): void {
    const list = this.getGRNs();
    const existingIdx = list.findIndex((g) => g.id === grn.id);
    if (existingIdx >= 0) {
      list[existingIdx] = grn;
    } else {
      list.unshift(grn);
    }
    localStorage.setItem(K_GRN_LIST, JSON.stringify(list));

    // Also queue for server sync
    this.enqueue("GRN", grn.id, grn, grn.idempotency_key);
  },

  // --------------------------------------------------------------------------
  // CASH TILL REGISTER MANAGEMENT
  // --------------------------------------------------------------------------
  getActiveTill(): TillSession | null {
    try {
      const raw = localStorage.getItem(K_TILL_SESSION);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },

  openTill(cashierId: string, cashierName: string, openingFloatCents: number): TillSession {
    const session: TillSession = {
      id: `till-${Date.now()}`,
      terminal_id: this.getTerminalId(),
      device_id: this.getDeviceId(),
      cashier_id: cashierId,
      cashier_name: cashierName,
      status: "OPEN",
      opened_at: new Date().toISOString(),
      opening_float_cents: openingFloatCents,
      cash_sales_cents: 0,
      cash_refunds_cents: 0,
      cash_in_cents: 0,
      cash_out_cents: 0,
      expected_cash_cents: openingFloatCents,
      movements: [
        {
          id: `mov-${Date.now()}`,
          type: "CASH_IN",
          amount_cents: openingFloatCents,
          reason: "Opening Float Cash Deposit",
          created_at: new Date().toISOString(),
          created_by: cashierName,
        },
      ],
    };
    localStorage.setItem(K_TILL_SESSION, JSON.stringify(session));
    return session;
  },

  recordTillSale(cashCents: number): void {
    const active = this.getActiveTill();
    if (!active || active.status !== "OPEN") return;

    active.cash_sales_cents += cashCents;
    active.expected_cash_cents += cashCents;
    localStorage.setItem(K_TILL_SESSION, JSON.stringify(active));
  },

  recordCashMovement(type: CashMovement["type"], amountCents: number, reason: string, cashierName: string): TillSession | null {
    const active = this.getActiveTill();
    if (!active || active.status !== "OPEN") return null;

    const movement: CashMovement = {
      id: `mov-${Date.now()}`,
      type,
      amount_cents: amountCents,
      reason,
      created_at: new Date().toISOString(),
      created_by: cashierName,
    };

    active.movements.push(movement);
    if (type === "CASH_IN") {
      active.cash_in_cents += amountCents;
      active.expected_cash_cents += amountCents;
    } else {
      active.cash_out_cents += amountCents;
      active.expected_cash_cents -= amountCents;
    }

    localStorage.setItem(K_TILL_SESSION, JSON.stringify(active));
    return active;
  },

  closeTill(countedActualCashCents: number, notes?: string): TillSession | null {
    const active = this.getActiveTill();
    if (!active) return null;

    active.status = "CLOSED";
    active.closed_at = new Date().toISOString();
    active.counted_cash_cents = countedActualCashCents;
    active.variance_cents = countedActualCashCents - active.expected_cash_cents;
    active.notes = notes;

    // Archive in history
    try {
      const historyRaw = localStorage.getItem(K_TILL_HISTORY);
      const history: TillSession[] = historyRaw ? JSON.parse(historyRaw) : [];
      history.unshift(active);
      localStorage.setItem(K_TILL_HISTORY, JSON.stringify(history));
    } catch (e) {
      console.error("Failed to archive till:", e);
    }

    localStorage.removeItem(K_TILL_SESSION);
    return active;
  },
};
