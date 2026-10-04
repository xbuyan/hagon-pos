import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { CSSProperties } from "react";
import { Bell, CheckCheck, X } from "lucide-react";
import {
  getUnreadNotificationCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  Notification,
} from "@/api/notifications";

export default function NotificationsBell() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    try {
      const [items, count] = await Promise.all([
        listNotifications(),
        getUnreadNotificationCount(),
      ]);
      setNotifications(items);
      setUnreadCount(count);
      setError("");
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load notifications.");
    }
  }, []);

  useEffect(() => {
    void refresh();
    const interval = window.setInterval(() => void refresh(), 30000);
    return () => window.clearInterval(interval);
  }, [refresh]);

  const markAllRead = async () => {
    try {
      await markAllNotificationsRead();
      await refresh();
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Could not update notifications.");
    }
  };

  const openNotification = async (item: Notification) => {
    try {
      if (!item.read_at) await markNotificationRead(item.id);
      await refresh();
      setOpen(false);
      if (item.link) navigate(item.link);
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Could not update notification.");
    }
  };

  return (
    <div style={{ position: "relative" }}>
      <button
        type="button"
        aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ""}`}
        aria-expanded={open}
        onClick={() => {
          setOpen((current) => !current);
          if (!open) void refresh();
        }}
        style={styles.bellButton}
      >
        <Bell size={18} />
        {unreadCount > 0 && <span style={styles.badge}>{unreadCount > 99 ? "99+" : unreadCount}</span>}
      </button>
      {open && (
        <section aria-label="Notifications" style={styles.panel}>
          <header style={styles.panelHeader}>
            <strong>Notifications</strong>
            <div style={{ display: "flex", gap: 8 }}>
              {unreadCount > 0 && (
                <button type="button" onClick={() => void markAllRead()} style={styles.iconButton} aria-label="Mark all as read" title="Mark all as read">
                  <CheckCheck size={16} />
                </button>
              )}
              <button type="button" onClick={() => setOpen(false)} style={styles.iconButton} aria-label="Close notifications">
                <X size={16} />
              </button>
            </div>
          </header>
          {error && <div role="alert" style={styles.error}>{error}</div>}
          <div style={styles.list}>
            {notifications.length === 0 && !error ? (
              <div style={styles.empty}>You’re all caught up.</div>
            ) : notifications.map((item) => (
              <button
                type="button"
                key={item.id}
                onClick={() => void openNotification(item)}
                style={{ ...styles.item, ...(item.read_at ? {} : styles.unreadItem) }}
              >
                <span style={styles.category}>{item.category.replace(/_/g, " ")}</span>
                <strong style={styles.title}>{item.title}</strong>
                <span style={styles.message}>{item.message}</span>
                <time style={styles.time} dateTime={item.created_at}>
                  {new Date(item.created_at).toLocaleString()}
                </time>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  bellButton: {
    position: "relative",
    display: "grid",
    placeItems: "center",
    width: 36,
    height: 36,
    borderRadius: 8,
    border: "1px solid #3f3f46",
    background: "#18181b",
    color: "#e4e4e7",
    cursor: "pointer",
  },
  badge: {
    position: "absolute",
    top: -6,
    right: -7,
    minWidth: 17,
    height: 17,
    padding: "0 4px",
    borderRadius: 999,
    background: "#dc2626",
    color: "#fff",
    fontSize: 10,
    lineHeight: "17px",
    fontWeight: 800,
    textAlign: "center",
  },
  panel: {
    position: "absolute",
    zIndex: 100,
    top: 44,
    right: 0,
    width: 360,
    maxWidth: "calc(100vw - 24px)",
    background: "#18181b",
    border: "1px solid #3f3f46",
    borderRadius: 10,
    boxShadow: "0 16px 40px rgba(0,0,0,.45)",
    color: "#f4f4f5",
    overflow: "hidden",
  },
  panelHeader: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "12px 14px",
    borderBottom: "1px solid #3f3f46",
  },
  iconButton: {
    display: "grid",
    placeItems: "center",
    width: 28,
    height: 28,
    border: 0,
    borderRadius: 6,
    background: "transparent",
    color: "#d4d4d8",
    cursor: "pointer",
  },
  list: { maxHeight: 420, overflowY: "auto" },
  item: {
    display: "flex",
    width: "100%",
    flexDirection: "column",
    gap: 4,
    padding: "12px 14px",
    border: 0,
    borderBottom: "1px solid #27272a",
    background: "transparent",
    color: "#e4e4e7",
    textAlign: "left",
    cursor: "pointer",
  },
  unreadItem: { background: "#27272a" },
  category: { color: "#f87171", fontSize: 10, fontWeight: 800, textTransform: "uppercase" },
  title: { fontSize: 13 },
  message: { color: "#a1a1aa", fontSize: 12, lineHeight: 1.4 },
  time: { color: "#71717a", fontSize: 10 },
  empty: { padding: 22, color: "#a1a1aa", fontSize: 13, textAlign: "center" },
  error: { padding: "8px 12px", color: "#fecaca", background: "#451a1a", fontSize: 12 },
};
