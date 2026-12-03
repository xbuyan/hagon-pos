import React from "react";
import StockChangeNotifications from "@/features/inventory/components/StockChangeNotifications";
import Sidebar from "@/layout/components/Sidebar";
import TopBar from "@/layout/components/TopBar";
import { useSystemStatus } from "@/hooks/useSystemStatus";

interface Props { children: React.ReactNode; }

export default function AppShell({ children }: Props) {
  const { apiOnline, offlinePendingCount } = useSystemStatus();
  return (
    <div className="hagon-shell">
      <Sidebar offlinePendingCount={offlinePendingCount} />
      <div className="hagon-workspace">
        <TopBar apiOnline={apiOnline} />
        <main className="hagon-main app-content">{children}</main>
      </div>
      <StockChangeNotifications />
    </div>
  );
}
