import React from "react";
import StockChangeNotifications from "@/features/inventory/components/StockChangeNotifications";
import Sidebar from "@/layout/components/Sidebar";
import TopBar from "@/layout/components/TopBar";
import { useSystemStatus } from "@/hooks/useSystemStatus";

interface Props {
  children: React.ReactNode;
}

export default function AppShell({ children }: Props) {
  const { apiOnline, offlinePendingCount } = useSystemStatus();

  return (
    <div style={styles.shell}>
      <TopBar apiOnline={apiOnline} />
      <div style={styles.mainLayout}>
        <Sidebar offlinePendingCount={offlinePendingCount} />
        <main style={styles.contentArea} className="app-content">{children}</main>
      </div>
      <StockChangeNotifications />
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  shell: {
    display: "flex",
    flexDirection: "column",
    minHeight: "100vh",
    backgroundColor: "var(--hagon-bg)",
    color: "var(--hagon-text-main)",
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
  },
  mainLayout: { display: "flex", flex: 1 },
  contentArea: {
    flex: 1,
    backgroundColor: "var(--hagon-bg)",
    overflowY: "auto",
    height: "calc(100vh - 57px)",
    color: "var(--hagon-text-main)",
  },
};
