import { useEffect, useState } from "react";
import { DataService } from "@/api/dataService";
import { OfflineEngine } from "@/api/offlineEngine";

export function useSystemStatus() {
  const [apiOnline, setApiOnline] = useState<boolean | null>(null);
  const [offlinePendingCount, setOfflinePendingCount] = useState(0);

  useEffect(() => {
    let active = true;

    async function refreshStatus() {
      const [online, pendingCount] = await Promise.all([
        DataService.checkHealth(),
        Promise.resolve(OfflineEngine.getPendingCount().total),
      ]);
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
