import { SyncQueueItem, SyncOperationType, TillSession, CashMovement, GoodsReceivedNote } from "@/types";

const K_QUEUE = "hagon_sync_queue";
const K_DEVICE_ID = "hagon_device_id";
const K_TERMINAL_ID = "hagon_terminal_id";
const K_LOCAL_SEQ = "hagon_local_sequence";
const K_TILL_SESSION = "hagon_active_till";
const K_TILL_HISTORY = "hagon_till_history";
const K_GRN_LIST = "hagon_grn_records";
const K_ENTITY_RESOLUTIONS = "hagon_entity_resolutions";
const QUEUE_DB_NAME = "hagon_offline_data";
const QUEUE_STORE_NAME = "sync_queue";

let queueDatabase: Promise<IDBDatabase> | null = null;

function openQueueDatabase(): Promise<IDBDatabase> {
  if (queueDatabase) return queueDatabase;
  queueDatabase = new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) {
      reject(new Error("IndexedDB is unavailable"));
      return;
    }
    const request = indexedDB.open(QUEUE_DB_NAME, 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(QUEUE_STORE_NAME)) {
        database.createObjectStore(QUEUE_STORE_NAME, { keyPath: "operation_id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Could not open offline storage"));
  });
  return queueDatabase;
}

async function queueRequest<T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await openQueueDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(QUEUE_STORE_NAME, mode);
    const request = operation(transaction.objectStore(QUEUE_STORE_NAME));
    let result: T;
    request.onsuccess = () => {
      result = request.result;
      if (mode === "readonly") resolve(result);
    };
    request.onerror = () => reject(request.error || new Error("Offline storage request failed"));
    transaction.oncomplete = () => resolve(result);
    transaction.onabort = () => reject(transaction.error || new Error("Offline storage transaction aborted"));
  });
}

function getLegacyQueue(): SyncQueueItem[] {
  try {
    const raw = localStorage.getItem(K_QUEUE);
    return raw ? JSON.parse(raw) as SyncQueueItem[] : [];
  } catch {
    return [];
  }
}

function writeQueueCache(queue: SyncQueueItem[]): void {
  try {
    localStorage.setItem(K_QUEUE, JSON.stringify(queue));
  } catch (error) {
    console.error("Could not update offline queue cache:", error);
  }
}

export const OfflineEngine = {
  getDeviceId(): string {
    let id = localStorage.getItem(K_DEVICE_ID);
    if (!id || id === "DEV-01") {
      id = `DEV-${typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`}`;
      localStorage.setItem(K_DEVICE_ID, id);
    }
    return id;
  },

  getTerminalId(): string {
    let id = localStorage.getItem(K_TERMINAL_ID);
    if (!id || id === "TILL-01") {
      id = `TILL-${this.getDeviceId().slice(-12)}`;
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
    const unique = typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    return `${this.getDeviceId()}:${type}:${unique}`;
  },

  getResolvedEntityId(entityType: string, localId: string): string {
    try {
      const resolutions = JSON.parse(localStorage.getItem(K_ENTITY_RESOLUTIONS) || "{}") as Record<string, string>;
      return resolutions[`${entityType}:${localId}`] || localId;
    } catch {
      return localId;
    }
  },

  setResolvedEntityId(entityType: string, localId: string, serverId: string): void {
    try {
      const resolutions = JSON.parse(localStorage.getItem(K_ENTITY_RESOLUTIONS) || "{}") as Record<string, string>;
      resolutions[`${entityType}:${localId}`] = serverId;
      localStorage.setItem(K_ENTITY_RESOLUTIONS, JSON.stringify(resolutions));
    } catch (error) {
      console.error("Could not persist offline entity mapping:", error);
    }
  },

  // --------------------------------------------------------------------------
  // SYNC QUEUE MANAGEMENT
  // --------------------------------------------------------------------------
  getSyncQueue(): SyncQueueItem[] {
    return getLegacyQueue();
  },

  saveSyncQueue(queue: SyncQueueItem[]): void {
    writeQueueCache(queue);
  },

  async initialize(): Promise<void> {
    try {
      const stored = await queueRequest<SyncQueueItem[]>("readonly", (store) => store.getAll());
      const storedIds = new Set(stored.map((item) => item.operation_id));
      for (const item of getLegacyQueue()) {
        if (!storedIds.has(item.operation_id)) {
          await queueRequest<IDBValidKey>("readwrite", (store) => store.put(item));
          stored.push(item);
        }
      }
      writeQueueCache(stored);
    } catch {
      // localStorage remains available as a fallback in restricted WebViews.
    }
  },

  async getSyncQueueDurable(): Promise<SyncQueueItem[]> {
    await this.initialize();
    try {
      const stored = await queueRequest<SyncQueueItem[]>("readonly", (store) => store.getAll());
      writeQueueCache(stored);
      return stored;
    } catch {
      return getLegacyQueue();
    }
  },

  async enqueue(
    entityType: SyncOperationType,
    entityId: string,
    payload: any,
    idempotencyKey?: string
  ): Promise<SyncQueueItem> {
    const key = idempotencyKey || this.generateIdempotencyKey(entityType);
    const sequence = this.getNextSequence();
    const item: SyncQueueItem = {
      operation_id: `op-${String(sequence).padStart(12, "0")}-${Math.random().toString(36).substring(6)}`,
      sequence,
      device_id: this.getDeviceId(),
      entity_type: entityType,
      entity_id: entityId,
      idempotency_key: key,
      payload,
      created_at: new Date().toISOString(),
      attempts: 0,
      status: "PENDING",
    };

    await this.initialize();
    try {
      await queueRequest<IDBValidKey>("readwrite", (store) => store.put(item));
      const queue = this.getSyncQueue();
      queue.push(item);
      this.saveSyncQueue(queue);
    } catch {
      const queue = this.getSyncQueue();
      queue.push(item);
      this.saveSyncQueue(queue);
    }
    return item;
  },

  getPendingCount(): { sales: number; grns: number; total: number } {
    const queue = this.getSyncQueue();
    const pending = queue.filter((q) => q.status === "PENDING" || q.status === "FAILED" || q.status === "CONFLICT" || q.status === "UPLOADING");
    const sales = pending.filter((q) => q.entity_type === "SALE" || q.entity_type === "RETURN").length;
    const grns = pending.filter((q) => q.entity_type === "GRN").length;
    return { sales, grns, total: pending.length };
  },

  async markItemStatus(operationId: string, status: SyncQueueItem["status"], error?: string): Promise<void> {
    const queue = await this.getSyncQueueDurable();
    const updated = queue.map((item) => {
      if (item.operation_id === operationId) {
        return {
          ...item,
          status,
          attempts: item.attempts + (status === "UPLOADING" ? 1 : 0),
          last_error: status === "SYNCED" ? undefined : error ?? item.last_error,
        };
      }
      return item;
    });

    const changed = updated.find((item) => item.operation_id === operationId);
    if (changed) {
      try {
        await queueRequest<IDBValidKey>("readwrite", (store) => store.put(changed));
      } catch {
        // Keep the localStorage copy when IndexedDB is restricted.
      }
    }

    this.saveSyncQueue(updated);
  },

  async clearSyncedQueue(): Promise<void> {
    const queue = await this.getSyncQueueDurable();
    const keep = queue.filter((q) => q.status !== "SYNCED");
    this.saveSyncQueue(keep);

    try {
      const database = await openQueueDatabase();
      await new Promise<void>((resolve, reject) => {
        const transaction = database.transaction(QUEUE_STORE_NAME, "readwrite");
        const store = transaction.objectStore(QUEUE_STORE_NAME);
        queue.filter((item) => item.status === "SYNCED").forEach((item) => store.delete(item.operation_id));
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
      });
    } catch {
      // The localStorage queue has already been updated.
    }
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

  cacheGRNs(grns: GoodsReceivedNote[]): void {
    try {
      localStorage.setItem(K_GRN_LIST, JSON.stringify(grns));
    } catch (error) {
      console.error("Could not cache GRNs:", error);
    }
  },

  async saveGRN(grn: GoodsReceivedNote, requestPayload: unknown = grn): Promise<void> {
    const list = this.getGRNs();
    const existingIdx = list.findIndex((g) => g.id === grn.id);
    if (existingIdx >= 0) {
      list[existingIdx] = grn;
    } else {
      list.unshift(grn);
    }
    localStorage.setItem(K_GRN_LIST, JSON.stringify(list));

    // Also queue for server sync
    await this.enqueue("GRN", grn.id, requestPayload, grn.idempotency_key);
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
