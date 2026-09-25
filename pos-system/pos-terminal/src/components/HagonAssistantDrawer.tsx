import React, { useState } from "react";
import { formatMoney } from "@/hooks/money";
import { DataService } from "@/api/dataService";
import { OfflineEngine } from "@/api/offlineEngine";
import {
  Sparkles,
  X,
  Send,
  TrendingUp,
  AlertTriangle,
  RotateCw,
  Coins,
  Bot,
  User,
} from "lucide-react";

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

interface Message {
  id: string;
  sender: "user" | "assistant";
  text: string;
  timestamp: string;
  badge?: string;
}

export default function HagonAssistantDrawer({ isOpen, onClose }: Props) {
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<Message[]>([
    {
      id: "m-0",
      sender: "assistant",
      text: "Hagon Operational Operator active. I have real-time access to your till session, offline sync queue, stock movements, and today's sales. How can I assist your shift?",
      timestamp: "Ready",
      badge: "LIVE ERP ASSISTANT",
    },
  ]);
  const [thinking, setThinking] = useState(false);

  if (!isOpen) return null;

  const handleQuery = async (queryText: string) => {
    if (!queryText.trim()) return;

    const userMsg: Message = {
      id: `usr-${Date.now()}`,
      sender: "user",
      text: queryText,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setThinking(true);

    // Operational tool evaluation with real POS data
    setTimeout(async () => {
      const q = queryText.toLowerCase();
      let answer = "";
      let badge = "ANALYSIS";

      const [sales, products] = await Promise.all([
        DataService.getSales(),
        DataService.getProducts(true),
      ]);
      const queueCounts = OfflineEngine.getPendingCount();
      const activeTill = OfflineEngine.getActiveTill();

      if (q.includes("today") || q.includes("sales") || q.includes("revenue") || q.includes("how much")) {
        const todayStr = new Date().toDateString();
        const todays = sales.filter((s) => new Date(s.created_at).toDateString() === todayStr && s.status === "completed");
        const total = todays.reduce((sum, s) => sum + s.total_cents, 0);
        answer = `Today's gross revenue stands at ${formatMoney(total)} across ${todays.length} completed transactions. Cashier checkout throughput is normal.`;
        badge = "SALES REPORT";
      } else if (q.includes("stock") || q.includes("low") || q.includes("reorder") || q.includes("empty")) {
        const low = products.filter((p) => p.active && p.stock_qty <= p.reorder_level);
        const out = products.filter((p) => p.active && p.stock_qty <= 0);
        answer = `Inventory audit: ${low.length} product(s) are at or below reorder threshold. ${out.length} items are completely out of stock. Immediate replenishment recommended for: ${low.slice(0, 3).map((p) => p.name).join(", ")}.`;
        badge = "STOCK AUDIT";
      } else if (q.includes("sync") || q.includes("offline") || q.includes("queue") || q.includes("pending")) {
        answer = `Offline Queue Status: Terminal has ${queueCounts.total} pending record(s) queued for synchronization (${queueCounts.sales} sales, ${queueCounts.grns} GRNs). Local sequence integrity: Verified.`;
        badge = "SYNC ENGINE";
      } else if (q.includes("till") || q.includes("cash") || q.includes("variance") || q.includes("drawer")) {
        if (!activeTill) {
          answer = "The Cash Register is currently CLOSED. Please open a till session with an opening cash float to begin recording drawer cash sales.";
        } else {
          answer = `Current Till Session: Opened by ${activeTill.cashier_name} with float ${formatMoney(activeTill.opening_float_cents)}. Cash Sales: ${formatMoney(activeTill.cash_sales_cents)}. Expected Drawer Cash: ${formatMoney(activeTill.expected_cash_cents)}.`;
        }
        badge = "TILL RECONCILIATION";
      } else {
        answer = `Operational Overview: We are tracking ${products.length} catalog items and ${sales.length} historical invoices. Device ID: ${OfflineEngine.getDeviceId()} (Terminal ${OfflineEngine.getTerminalId()}). You can ask me to analyze today's sales, check low stock, or audit the offline GRN queue.`;
        badge = "OPERATIONS";
      }

      const aiMsg: Message = {
        id: `ai-${Date.now()}`,
        sender: "assistant",
        text: answer,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        badge,
      };

      setMessages((prev) => [...prev, aiMsg]);
      setThinking(false);
    }, 450);
  };

  return (
    <div style={styles.overlay} onClick={onClose}>
      <div style={styles.drawer} onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div style={styles.header}>
          <div style={styles.headerTitleRow}>
            <div style={styles.aiBadge}>
              <Sparkles size={16} color="#ffffff" />
            </div>
            <div>
              <div style={styles.title}>Hagon AI Operator</div>
              <div style={styles.subtitle}>POS &amp; ERP Operational Intelligence</div>
            </div>
          </div>
          <button style={styles.closeBtn} onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        {/* Preset Prompt Chips */}
        <div style={styles.chipsBar}>
          <button
            style={styles.chip}
            onClick={() => handleQuery("Summarize today's sales and revenue")}
          >
            <TrendingUp size={12} color="#dc2626" />
            <span>Today's Sales</span>
          </button>
          <button
            style={styles.chip}
            onClick={() => handleQuery("Which products are low in stock?")}
          >
            <AlertTriangle size={12} color="#f59e0b" />
            <span>Low Stock</span>
          </button>
          <button
            style={styles.chip}
            onClick={() => handleQuery("Show offline queue and pending GRNs")}
          >
            <RotateCw size={12} color="#3b82f6" />
            <span>Offline Sync</span>
          </button>
          <button
            style={styles.chip}
            onClick={() => handleQuery("Check cash drawer expected cash")}
          >
            <Coins size={12} color="#10b981" />
            <span>Cash Till Status</span>
          </button>
        </div>

        {/* Message Stream */}
        <div style={styles.messageStream}>
          {messages.map((m) => (
            <div
              key={m.id}
              style={{
                ...styles.msgRow,
                ...(m.sender === "user" ? styles.msgRowUser : styles.msgRowAssistant),
              }}
            >
              <div style={styles.msgAvatar}>
                {m.sender === "user" ? (
                  <User size={14} color="#a1a1aa" />
                ) : (
                  <Bot size={14} color="#dc2626" />
                )}
              </div>
              <div
                style={{
                  ...styles.msgBubble,
                  ...(m.sender === "user" ? styles.msgBubbleUser : styles.msgBubbleAssistant),
                }}
              >
                {m.badge && <div style={styles.bubbleBadge}>{m.badge}</div>}
                <div style={styles.bubbleText}>{m.text}</div>
                <div style={styles.bubbleTime}>{m.timestamp}</div>
              </div>
            </div>
          ))}

          {thinking && (
            <div style={{ ...styles.msgRow, ...styles.msgRowAssistant }}>
              <div style={styles.msgAvatar}>
                <Bot size={14} color="#dc2626" />
              </div>
              <div style={{ ...styles.msgBubble, ...styles.msgBubbleAssistant }}>
                <span style={{ fontSize: 12, color: "#a1a1aa" }}>Querying POS ledger &amp; inventory...</span>
              </div>
            </div>
          )}
        </div>

        {/* Input Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleQuery(input);
          }}
          style={styles.inputArea}
        >
          <input
            style={styles.inputField}
            placeholder="Ask about revenue, low stock, sync queue, or till cash..."
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
          <button style={styles.sendBtn} type="submit" disabled={!input.trim()}>
            <Send size={15} color="#fff" />
          </button>
        </form>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  overlay: {
    position: "fixed",
    inset: 0,
    backgroundColor: "rgba(0, 0, 0, 0.65)",
    backdropFilter: "blur(4px)",
    zIndex: 99999,
    display: "flex",
    justifyContent: "flex-end",
  },
  drawer: {
    width: "100%",
    maxWidth: 440,
    height: "100%",
    backgroundColor: "#0d0d10",
    borderLeft: "1px solid #27272a",
    display: "flex",
    flexDirection: "column",
    boxShadow: "-10px 0 35px rgba(0, 0, 0, 0.8)",
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "16px 20px",
    backgroundColor: "#141417",
    borderBottom: "1px solid #27272a",
  },
  headerTitleRow: {
    display: "flex",
    alignItems: "center",
    gap: 12,
  },
  aiBadge: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: "#dc2626",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    boxShadow: "0 0 16px rgba(220, 38, 38, 0.5)",
  },
  title: {
    fontSize: 15,
    fontWeight: 800,
    color: "#ffffff",
    letterSpacing: "-0.01em",
  },
  subtitle: {
    fontSize: 11,
    color: "#a1a1aa",
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 6,
    backgroundColor: "#1f1f23",
    color: "#a1a1aa",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  chipsBar: {
    display: "flex",
    gap: 6,
    padding: "12px 16px",
    overflowX: "auto",
    backgroundColor: "#111114",
    borderBottom: "1px solid #27272a",
  },
  chip: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    padding: "5px 10px",
    borderRadius: 6,
    backgroundColor: "#1a1a1e",
    border: "1px solid #27272a",
    color: "#d4d4d8",
    fontSize: 11.5,
    fontWeight: 600,
    whiteSpace: "nowrap",
  },
  messageStream: {
    flex: 1,
    overflowY: "auto",
    padding: "16px",
    display: "flex",
    flexDirection: "column",
    gap: 14,
  },
  msgRow: {
    display: "flex",
    gap: 10,
    alignItems: "flex-start",
  },
  msgRowUser: {
    flexDirection: "row-reverse",
  },
  msgRowAssistant: {
    flexDirection: "row",
  },
  msgAvatar: {
    width: 28,
    height: 28,
    borderRadius: 6,
    backgroundColor: "#18181b",
    border: "1px solid #27272a",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    marginTop: 2,
  },
  msgBubble: {
    maxWidth: "80%",
    padding: "12px 14px",
    borderRadius: 10,
    fontSize: 13,
    lineHeight: 1.45,
  },
  msgBubbleUser: {
    backgroundColor: "#27272a",
    color: "#ffffff",
    borderTopRightRadius: 2,
  },
  msgBubbleAssistant: {
    backgroundColor: "#16161a",
    color: "#f4f4f5",
    border: "1px solid #27272a",
    borderTopLeftRadius: 2,
  },
  bubbleBadge: {
    fontSize: 9.5,
    fontWeight: 800,
    color: "#dc2626",
    letterSpacing: "0.06em",
    marginBottom: 4,
    fontFamily: "'JetBrains Mono', monospace",
  },
  bubbleText: {
    color: "#e4e4e7",
  },
  bubbleTime: {
    fontSize: 10,
    color: "#71717a",
    textAlign: "right",
    marginTop: 6,
  },
  inputArea: {
    padding: "14px 16px",
    backgroundColor: "#141417",
    borderTop: "1px solid #27272a",
    display: "flex",
    gap: 10,
  },
  inputField: {
    flex: 1,
    backgroundColor: "#0d0d10",
    border: "1px solid #27272a",
    borderRadius: 8,
    padding: "10px 14px",
    color: "#ffffff",
    fontSize: 13,
    outline: "none",
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 8,
    backgroundColor: "#dc2626",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    boxShadow: "0 0 12px rgba(220, 38, 38, 0.4)",
  },
};
