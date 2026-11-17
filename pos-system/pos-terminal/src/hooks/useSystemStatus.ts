import { useEffect, useState } from "react";
import { DataService } from "@/api/dataService";
import { OfflineEngine } from "@/api/offlineEngine";
import { syncPendingOperations } from "@/api/syncService";

export function useSystemStatus() {
  const [apiOnline, setApiOnline] = useState<boolean | null>(null);
  const [offlinePendingCount, setOfflinePendingCount] = useState(0);

  useEffect(() => {
    let active = true;

    async function refreshStatus() {
      await OfflineEngine.initialize();
      const online = await DataService.checkHealth();
      if (online) await syncPendingOperations();
      const pendingCount = OfflineEngine.getPendingCount().total;
      if (!active) return;
      setApiOnline(online);
      setOfflinePendingCount(pendingCount);
    }

    void refreshStatus();
    const interval = window.setInterval(() => void refreshStatus(), 10000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, []);

  return { apiOnline, offlinePendingCount };
}
