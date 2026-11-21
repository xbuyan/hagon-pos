import { api } from "@/api/client";
import { OfflineEngine } from "@/api/offlineEngine";
import type { SyncQueueItem } from "@/types";

export interface SyncSummary {
  synced: number;
  failed: number;
  conflicts: number;
}

let activeSync: Promise<SyncSummary> | null = null;
let activeSyncRetriesFailed = false;

export function syncPendingOperations(options: { retryFailed?: boolean } = {}): Promise<SyncSummary> {
  const retryFailed = options.retryFailed === true;
  if (activeSync) {
    if (!retryFailed || activeSyncRetriesFailed) return activeSync;

    const currentSync = activeSync;
    activeSyncRetriesFailed = true;
    const followUpSync = currentSync.then(async (currentSummary) => {
      const retrySummary = await runSync(true);
      return {
        synced: currentSummary.synced + retrySummary.synced,
        failed: currentSummary.failed + retrySummary.failed,
        conflicts: currentSummary.conflicts + retrySummary.conflicts,
      };
    });
    const trackedSync = followUpSync.finally(() => {
      if (activeSync === trackedSync) {
        activeSync = null;
        activeSyncRetriesFailed = false;
      }
    });
    activeSync = trackedSync;
    return trackedSync;
  }

  activeSyncRetriesFailed = retryFailed;
  const sync = runSync(retryFailed);
  const trackedSync = sync.finally(() => {
    if (activeSync === trackedSync) {
      activeSync = null;
      activeSyncRetriesFailed = false;
    }
  });
  activeSync = trackedSync;
  return trackedSync;
}

async function runSync(retryFailed: boolean): Promise<SyncSummary> {
  const summary: SyncSummary = { synced: 0, failed: 0, conflicts: 0 };
  if (typeof navigator !== "undefined" && !navigator.onLine) return summary;

  const queue = (await OfflineEngine.getSyncQueueDurable())
    .filter((item) => item.status === "PENDING" || item.status === "UPLOADING" || (retryFailed && item.status === "FAILED"))
    .sort((left, right) => left.created_at.localeCompare(right.created_at) || (left.sequence ?? 0) - (right.sequence ?? 0));

  for (const item of queue) {
    if (typeof navigator !== "undefined" && !navigator.onLine) break;
    await OfflineEngine.markItemStatus(item.operation_id, "UPLOADING");
    try {
      await replay(item);
      await OfflineEngine.markItemStatus(item.operation_id, "SYNCED");
      summary.synced += 1;
    } catch (error) {
      const status = (error as { response?: { status?: number } }).response?.status;
      const message = (error as { response?: { data?: { error?: string } } }).response?.data?.error
        ?? (error instanceof Error ? error.message : "Sync failed");
      if (status === 409) {
        await OfflineEngine.markItemStatus(item.operation_id, "CONFLICT", message);
        summary.conflicts += 1;
        continue;
      }
      await OfflineEngine.markItemStatus(item.operation_id, status ? "FAILED" : "PENDING", message);
      summary.failed += 1;
      if (!status || status >= 500) break;
    }
  }
  return summary;
}

async function replay(item: SyncQueueItem): Promise<void> {
  const payload = item.payload as Record<string, unknown>;
  switch (item.entity_type) {
    case "SALE":
      {
        const response = await api.post<{ id?: string; receipt_no?: string }>("/sales", payload);
        if (response.data.id) OfflineEngine.setResolvedEntityId("SALE", item.entity_id, response.data.id);
        if (payload.offline_receipt_no && response.data.receipt_no) {
          OfflineEngine.setResolvedEntityId("SALE_REFERENCE", String(payload.offline_receipt_no), response.data.receipt_no);
        }
      }
      return;
    case "GRN": {
      const response = await api.post<{ grn_number?: string; items?: Array<{ product_id: string }> }>("/grns", payload);
      if (payload.offline_grn_number && response.data.grn_number) {
        OfflineEngine.setResolvedEntityId("GRN_REFERENCE", String(payload.offline_grn_number), response.data.grn_number);
      }
      const requestItems = Array.isArray(payload.items) ? payload.items as Array<{ product_id?: string }> : [];
      requestItems.forEach((requestItem, index) => {
        const remoteProductID = response.data.items?.[index]?.product_id;
        if (!requestItem.product_id && remoteProductID) {
          OfflineEngine.setResolvedEntityId("PRODUCT", `offline-product-${String(payload.idempotency_key)}-${index}`, remoteProductID);
        }
      });
      return;
    }
    case "LPO_CREATE":
      {
        const response = await api.post<{ id?: string; lpo_number?: string }>("/lpos", payload);
        if (response.data.id) OfflineEngine.setResolvedEntityId("LPO", item.entity_id, response.data.id);
        if (payload.offline_lpo_number && response.data.lpo_number) {
          OfflineEngine.setResolvedEntityId("LPO_REFERENCE", String(payload.offline_lpo_number), response.data.lpo_number);
        }
        if (response.data.id) {
          const detail = await api.get<{ items?: Array<{ id?: string }> }>(`/lpos/${encodeURIComponent(response.data.id)}`);
          const requestItems = Array.isArray(payload.items) ? payload.items : [];
          requestItems.forEach((_, index) => {
            const localItemID = `offline-lpo-item-${String(payload.idempotency_key)}-${index}`;
            const serverItemID = detail.data.items?.[index]?.id;
            if (serverItemID) OfflineEngine.setResolvedEntityId("LPO_ITEM", `${item.entity_id}:${localItemID}`, serverItemID);
          });
        }
      }
      return;
    case "LPO_SEND": {
      const lpoId = OfflineEngine.getResolvedEntityId("LPO", item.entity_id);
      await api.post(`/lpos/${encodeURIComponent(lpoId)}/send`);
      return;
    }
    case "LPO_RECEIVE": {
      const lpoId = OfflineEngine.getResolvedEntityId("LPO", item.entity_id);
      const receiveItems = Array.isArray(payload.items) ? payload.items as Array<Record<string, unknown>> : [];
      const resolvedPayload = {
        ...payload,
        items: receiveItems.map((receiveItem) => ({
          ...receiveItem,
          lpo_item_id: receiveItem.lpo_item_id
            ? OfflineEngine.getResolvedEntityId("LPO_ITEM", `${item.entity_id}:${String(receiveItem.lpo_item_id)}`)
            : receiveItem.lpo_item_id,
        })),
      };
      await api.post(`/lpos/${encodeURIComponent(lpoId)}/receive`, resolvedPayload);
      return;
    }
    case "QUALITY_INSPECTION": {
      const sourceReference = String(payload.reference ?? "");
      const lpoReference = OfflineEngine.getResolvedEntityId("LPO_REFERENCE", sourceReference);
      const grnReference = OfflineEngine.getResolvedEntityId("GRN_REFERENCE", sourceReference);
      const saleReference = OfflineEngine.getResolvedEntityId("SALE_REFERENCE", sourceReference);
      const productID = OfflineEngine.getResolvedEntityId("PRODUCT", String(payload.product_id ?? ""));
      await api.post("/quality", {
        ...payload,
        reference: lpoReference !== sourceReference ? lpoReference : grnReference !== sourceReference ? grnReference : saleReference,
        product_id: productID,
      });
      return;
    }
    case "RETURN": {
      const saleId = OfflineEngine.getResolvedEntityId("SALE", String(payload.local_sale_id ?? ""));
      await api.post(`/sales/${encodeURIComponent(saleId)}/return`, payload.request);
      return;
    }
    case "STOCK_ADJUST":
      await api.patch(`/products/${encodeURIComponent(item.entity_id)}/stock`, payload);
      return;
    case "TILL_MOVE":
      await api.post(`/tills/${encodeURIComponent(String(payload.till_session_id))}/movements`, payload);
      return;
  }
}
