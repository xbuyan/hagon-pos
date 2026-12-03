import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { CSSProperties } from "react";
import { Bell, Check, CheckCheck, X } from "lucide-react";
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
  const [markingReadId, setMarkingReadId] = useState<string | null>(null);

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
      setNotifications([]);
      setUnreadCount(0);
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Could not update notifications.");
    }
  };

  const markRead = async (item: Notification) => {
    if (item.read_at || markingReadId) return;
    setMarkingReadId(item.id);
    try {
      await markNotificationRead(item.id);
      setNotifications((current) => current.filter((notification) => notification.id !== item.id));
      setUnreadCount((current) => Math.max(0, current - 1));
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Could not update notification.");
    } finally {
      setMarkingReadId(null);
    }
  };

  const openNotification = async (item: Notification) => {
    try {
      if (!item.read_at) {
        await markNotificationRead(item.id);
        setNotifications((current) => current.filter((notification) => notification.id !== item.id));
        setUnreadCount((current) => Math.max(0, current - 1));
      }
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
        <section aria-label="Notifications" style={styles.panel} className="notification-panel">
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
              <article
                key={item.id}
                className={`notification-item${item.read_at ? "" : " notification-unread"}`}
                style={{ ...styles.item, ...(item.read_at ? {} : styles.unreadItem) }}
              >
                <button type="button" onClick={() => void openNotification(item)} style={styles.itemContent}>
                  <span style={styles.category} className="notification-category">{item.category.replace(/_/g, " ")}</span>
                  <strong style={styles.title} className="notification-title">{item.title}</strong>
                  <span style={styles.message} className="notification-message">{item.message}</span>
                  <time style={styles.time} className="notification-time" dateTime={item.created_at}>
                    {new Date(item.created_at).toLocaleString()}
                  </time>
                </button>
                {!item.read_at && (
                  <button
                    type="button"
                    onClick={() => void markRead(item)}
                    disabled={markingReadId === item.id}
                    style={styles.markReadButton}
                    className="notification-mark-read"
                    aria-label={`Mark ${item.title} as read`}
                    title="Mark as read"
                  >
                    <Check size={14} />
                    <span>{markingReadId === item.id ? "Saving..." : "Mark as read"}</span>
                  </button>
                )}
              </article>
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
    border: "1px solid var(--hagon-border-strong)",
    background: "var(--hagon-surface-2)",
    color: "var(--hagon-text-main)",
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
    background: "var(--hagon-red)",
    color: "var(--hagon-text-pure)",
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
    background: "var(--hagon-surface-2)",
    border: "1px solid var(--hagon-border-strong)",
    borderRadius: 10,
    boxShadow: "0 16px 40px rgba(0,0,0,.45)",
    color: "var(--hagon-text-main)",
    overflow: "hidden",
  },
  panelHeader: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "12px 14px",
    borderBottom: "1px solid var(--hagon-border-strong)",
  },
  iconButton: {
    display: "grid",
    placeItems: "center",
    width: 28,
    height: 28,
    border: 0,
    borderRadius: 6,
    background: "transparent",
    color: "var(--hagon-text-muted)",
    cursor: "pointer",
  },
  list: { maxHeight: 420, overflowY: "auto" },
  item: {
    display: "flex",
    width: "100%",
    flexDirection: "column",
    gap: 4,
    padding: "8px 10px",
    border: 0,
    borderBottom: "1px solid var(--hagon-border)",
    background: "transparent",
    color: "var(--hagon-text-main)",
  },
  unreadItem: { background: "var(--hagon-surface-3)" },
  itemContent: {
    display: "flex",
    width: "100%",
    flexDirection: "column",
    gap: 4,
    padding: "4px",
    border: 0,
    background: "transparent",
    color: "inherit",
    textAlign: "left",
    cursor: "pointer",
  },
  markReadButton: {
    display: "inline-flex",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 5,
    padding: "4px 6px",
    border: 0,
    borderRadius: 4,
    background: "transparent",
    color: "var(--hagon-text-muted)",
    fontSize: 11,
    fontWeight: 700,
    cursor: "pointer",
  },
  category: { color: "var(--hagon-red-hover)", fontSize: 10, fontWeight: 800, textTransform: "uppercase" },
  title: { fontSize: 13 },
  message: { color: "var(--hagon-text-muted)", fontSize: 12, lineHeight: 1.4 },
  time: { color: "var(--hagon-text-dark)", fontSize: 10 },
  empty: { padding: 22, color: "var(--hagon-text-muted)", fontSize: 13, textAlign: "center" },
  error: { padding: "8px 12px", color: "#fecaca", background: "#451a1a", fontSize: 12 },
};
