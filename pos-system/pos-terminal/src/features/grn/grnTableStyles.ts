import type React from "react";

export const grnTableStyles: Record<string, React.CSSProperties> = {
  subTable: { width: "100%", borderCollapse: "collapse", fontSize: 12, marginTop: 6 },
  subTableHead: { backgroundColor: "var(--hagon-surface-2)", color: "var(--hagon-text-muted)", fontSize: 11, borderBottom: "1px solid #27272a" },
  subTableRow: { borderBottom: "1px solid #1f1f23" },
};
