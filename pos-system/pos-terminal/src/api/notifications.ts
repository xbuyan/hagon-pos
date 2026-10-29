import { api } from "./client";

export type NotificationCategory =
  | "low_stock"
  | "expiry"
  | "payment"
  | "failed_payment"
  | "customer_credit"
  | "supplier"
  | "purchase_approval"
  | "expense_approval"
  | "refund"
  | "suspicious_activity"
  | "sales_target"
  | "invoice_overdue"
  | "payroll"
  | "maintenance"
  | "employee_leave";

export interface Notification {
  id: string;
  category: NotificationCategory;
  title: string;
  message: string;
  link?: string;
  created_at: string;
  read_at: string | null;
}

export async function listNotifications(limit = 30): Promise<Notification[]> {
  const response = await api.get<Notification[]>("/notifications", {
    params: { limit, unread_only: "true" },
  });
  return response.data;
}

export async function getUnreadNotificationCount(): Promise<number> {
  const response = await api.get<{ unread_count: number }>("/notifications/unread-count");
  return response.data.unread_count;
}

export async function markNotificationRead(id: string): Promise<void> {
  await api.patch(`/notifications/${encodeURIComponent(id)}/read`);
}

export async function markAllNotificationsRead(): Promise<void> {
  await api.post("/notifications/read-all");
}
