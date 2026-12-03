import React, { useState } from "react";
import { askAssistant } from "@/api/assistant";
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
      text: "Ask me for POS guidance, troubleshooting, or recommendations based on your store's live sales, inventory, and purchasing data.",
      timestamp: "Ready",
      badge: "STORE INSIGHTS",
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

    try {
      const history = messages
        .filter((message) => message.id !== "m-0")
        .slice(-6)
        .map((message) => ({
          role: message.sender,
          content: message.text,
        }));
      const answer = await askAssistant(queryText, history);
      setMessages((prev) => [...prev, {
        id: `ai-${Date.now()}`,
        sender: "assistant",
        text: answer,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        badge: "POS ADVISOR",
      }]);
    } catch (error) {
      const responseMessage = (error as { response?: { data?: { error?: string } }; message?: string })
        .response?.data?.error || (error as Error).message;
      setMessages((prev) => [...prev, {
        id: `ai-error-${Date.now()}`,
        sender: "assistant",
        text: responseMessage || "I couldn't reach the POS assistant. Check that the server and AI configuration are available, then try again.",
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        badge: "UNAVAILABLE",
      }]);
    } finally {
      setThinking(false);
    }
  };

  return (
    <div style={styles.overlay} onClick={onClose}>
      <div style={styles.drawer} onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div style={styles.header}>
          <div style={styles.headerTitleRow}>
            <div style={styles.aiBadge}>
              <Sparkles size={16} color="var(--hagon-text-pure)" />
            </div>
            <div>
              <div style={styles.title}>Hagon AI Operator</div>
              <div style={styles.subtitle}>POS advice grounded in live store data</div>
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
            <TrendingUp size={12} color="var(--hagon-red)" />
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
            onClick={() => handleQuery("How should I prioritize inventory replenishment?")}
          >
            <RotateCw size={12} color="var(--hagon-red)" />
            <span>Replenishment Advice</span>
          </button>
          <button
            style={styles.chip}
            onClick={() => handleQuery("How do I resolve a cash drawer variance?")}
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
                  <User size={14} color="var(--hagon-text-muted)" />
                ) : (
                  <Bot size={14} color="var(--hagon-red)" />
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
                <Bot size={14} color="var(--hagon-red)" />
              </div>
              <div style={{ ...styles.msgBubble, ...styles.msgBubbleAssistant }}>
                <span style={{ fontSize: 12, color: "var(--hagon-text-muted)" }}>Reviewing your store data...</span>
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
            placeholder="Ask anything about the POS or your store..."
            maxLength={2000}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={thinking}
          />
          <button style={styles.sendBtn} type="submit" disabled={!input.trim() || thinking}>
            <Send size={15} color="var(--hagon-text-pure)" />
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
    backgroundColor: "var(--hagon-surface-0)",
    borderLeft: "1px solid var(--hagon-border)",
    display: "flex",
    flexDirection: "column",
    boxShadow: "-10px 0 35px rgba(0, 0, 0, 0.8)",
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "16px 20px",
    backgroundColor: "var(--hagon-surface-1)",
    borderBottom: "1px solid var(--hagon-border)",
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
    backgroundColor: "var(--hagon-red)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    boxShadow: "0 0 16px rgba(220, 38, 38, 0.5)",
  },
  title: {
    fontSize: 15,
    fontWeight: 800,
    color: "var(--hagon-text-pure)",
    letterSpacing: "-0.01em",
  },
  subtitle: {
    fontSize: 11,
    color: "var(--hagon-text-muted)",
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 6,
    backgroundColor: "var(--hagon-surface-2)",
    color: "var(--hagon-text-muted)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  chipsBar: {
    display: "flex",
    gap: 6,
    padding: "12px 16px",
    overflowX: "auto",
    backgroundColor: "var(--hagon-surface-0)",
    borderBottom: "1px solid var(--hagon-border)",
  },
  chip: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    padding: "5px 10px",
    borderRadius: 6,
    backgroundColor: "var(--hagon-surface-2)",
    border: "1px solid var(--hagon-border)",
    color: "var(--hagon-text-main)",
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
    backgroundColor: "var(--hagon-surface-2)",
    border: "1px solid var(--hagon-border)",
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
    backgroundColor: "var(--hagon-surface-3)",
    color: "var(--hagon-text-pure)",
    borderTopRightRadius: 2,
  },
  msgBubbleAssistant: {
    backgroundColor: "var(--hagon-surface-1)",
    color: "var(--hagon-text-main)",
    border: "1px solid var(--hagon-border)",
    borderTopLeftRadius: 2,
  },
  bubbleBadge: {
    fontSize: 9.5,
    fontWeight: 800,
    color: "var(--hagon-red)",
    letterSpacing: "0.06em",
    marginBottom: 4,
    fontFamily: "'JetBrains Mono', monospace",
  },
  bubbleText: {
    color: "var(--hagon-text-main)",
  },
  bubbleTime: {
    fontSize: 10,
    color: "var(--hagon-text-dark)",
    textAlign: "right",
    marginTop: 6,
  },
  inputArea: {
    padding: "14px 16px",
    backgroundColor: "var(--hagon-surface-1)",
    borderTop: "1px solid var(--hagon-border)",
    display: "flex",
    gap: 10,
  },
  inputField: {
    flex: 1,
    backgroundColor: "var(--hagon-surface-0)",
    border: "1px solid var(--hagon-border)",
    borderRadius: 8,
    padding: "10px 14px",
    color: "var(--hagon-text-pure)",
    fontSize: 13,
    outline: "none",
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 8,
    backgroundColor: "var(--hagon-red)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    boxShadow: "0 0 12px rgba(220, 38, 38, 0.4)",
  },
};
