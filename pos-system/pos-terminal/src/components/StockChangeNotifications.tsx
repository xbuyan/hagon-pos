import { useEffect, useRef, useState } from "react";
import { DataService } from "@/api/dataService";
import { Product } from "@/types";
import { Bell, Boxes, X } from "lucide-react";

interface StockChange {
  id: string;
  message: string;
}

export default function StockChangeNotifications() {
  const previousStock = useRef<Map<string, Product> | null>(null);
  const [notifications, setNotifications] = useState<StockChange[]>([]);

  useEffect(() => {
    let active = true;
    let polling = false;
    const timers = new Set<ReturnType<typeof setTimeout>>();

    async function pollStock() {
      if (polling || document.visibilityState === "hidden") return;
      polling = true;
      try {
        if (!(await DataService.checkHealth())) return;
        const products = await DataService.getProducts(true);
        if (!active) return;

        const current = new Map(products.map((product) => [product.id, product]));
        const previous = previousStock.current;
        previousStock.current = current;
        if (!previous) return;

        for (const product of products) {
          const oldProduct = previous.get(product.id);
          if (!oldProduct || oldProduct.stock_qty === product.stock_qty) continue;

          const change = product.stock_qty - oldProduct.stock_qty;
          const id = `${product.id}-${Date.now()}-${Math.random()}`;
          const message = change > 0
            ? `${product.name}: stock increased by ${change} (${product.stock_qty} on hand).`
            : `${product.name}: stock decreased by ${Math.abs(change)} (${product.stock_qty} on hand).`;
          setNotifications((items) => [{ id, message }, ...items].slice(0, 4));

          const timer = setTimeout(() => {
            setNotifications((items) => items.filter((item) => item.id !== id));
            timers.delete(timer);
          }, 8000);
          timers.add(timer);
        }
      } catch (error) {
        console.error("Unable to refresh live stock notifications:", error);
      } finally {
        polling = false;
      }
    }

    void pollStock();
    const interval = setInterval(() => void pollStock(), 5000);
    return () => {
      active = false;
      clearInterval(interval);
      timers.forEach(clearTimeout);
    };
  }, []);

  if (notifications.length === 0) return null;

  return (
    <div className="stock-notifications no-print" aria-live="polite" aria-label="Live stock notifications">
      {notifications.map((notification) => (
        <div className="stock-notification" key={notification.id}>
          <span className="stock-notification-icon"><Boxes size={17} /></span>
          <span className="stock-notification-message">
            <strong><Bell size={13} /> Stock updated</strong>
            {notification.message}
          </span>
          <button
            type="button"
            className="stock-notification-dismiss"
            aria-label="Dismiss stock notification"
            onClick={() => setNotifications((items) => items.filter((item) => item.id !== notification.id))}
          >
            <X size={15} />
          </button>
        </div>
      ))}
    </div>
  );
}
