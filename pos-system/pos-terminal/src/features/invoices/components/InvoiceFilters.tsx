import { Search } from "lucide-react";

interface Props {
  search: string;
  onSearchChange: (value: string) => void;
  datePreset: string;
  onDatePresetChange: (preset: string) => void;
  status: string;
  onStatusChange: (value: string) => void;
  payment: string;
  onPaymentChange: (value: string) => void;
  fromDate: string;
  onFromDateChange: (value: string) => void;
  toDate: string;
  onToDateChange: (value: string) => void;
}

const presets = [
  { id: "all", label: "All Time" },
  { id: "today", label: "Today" },
  { id: "yesterday", label: "Yesterday" },
  { id: "7days", label: "7 Days" },
  { id: "month", label: "This Month" },
];

export default function InvoiceFilters({
  search,
  onSearchChange,
  datePreset,
  onDatePresetChange,
  status,
  onStatusChange,
  payment,
  onPaymentChange,
  fromDate,
  onFromDateChange,
  toDate,
  onToDateChange,
}: Props) {
  return (
    <section style={styles.container} aria-label="Filter invoices">
      <div style={styles.mainRow}>
        <div style={styles.searchBox}>
          <Search size={16} color="#94a3b8" />
          <input
            style={styles.searchInput}
            placeholder="Search receipt #, customer name, or cashier..."
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
          />
        </div>
        <div style={styles.presetGroup}>
          {presets.map((preset) => <button
            key={preset.id}
            type="button"
            style={{ ...styles.presetButton, ...(datePreset === preset.id ? styles.presetButtonActive : {}) }}
            onClick={() => onDatePresetChange(preset.id)}
          >{preset.label}</button>)}
        </div>
      </div>

      <div style={styles.subRow}>
        <label style={styles.filterItem}>
          <span style={styles.label}>Status</span>
          <select style={styles.select} value={status} onChange={(event) => onStatusChange(event.target.value)}>
            <option value="all">All Statuses</option>
            <option value="completed">Completed</option>
            <option value="voided">Voided</option>
            <option value="refunded">Refunded</option>
          </select>
        </label>
        <label style={styles.filterItem}>
          <span style={styles.label}>Payment Method</span>
          <select style={styles.select} value={payment} onChange={(event) => onPaymentChange(event.target.value)}>
            <option value="all">All Methods</option>
            <option value="cash">Cash Till</option>
            <option value="mpesa">M-Pesa</option>
            <option value="card">Card</option>
            <option value="other">Other / Split</option>
          </select>
        </label>
        <label style={styles.filterItem}>
          <span style={styles.label}>From</span>
          <input type="date" style={styles.dateInput} value={fromDate} onChange={(event) => onFromDateChange(event.target.value)} />
        </label>
        <label style={styles.filterItem}>
          <span style={styles.label}>To</span>
          <input type="date" style={styles.dateInput} value={toDate} onChange={(event) => onToDateChange(event.target.value)} />
        </label>
      </div>
    </section>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: { display: "flex", flexDirection: "column", gap: 12, padding: 16, border: "1px solid #27272a", borderRadius: 8, background: "#121215" },
  mainRow: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, flexWrap: "wrap" },
  searchBox: { display: "flex", alignItems: "center", gap: 4, minWidth: 260, flex: 1, padding: "0 12px", border: "1px solid #27272a", borderRadius: 6, background: "#09090b" },
  searchInput: { width: "100%", padding: "9px 10px", border: "none", outline: "none", background: "transparent", color: "#f4f4f5", fontSize: 13 },
  presetGroup: { display: "flex", gap: 6, flexWrap: "wrap" },
  presetButton: { padding: "6px 12px", border: "1px solid #27272a", borderRadius: 6, background: "#18181b", color: "#a1a1aa", fontSize: 11.5, fontWeight: 600, cursor: "pointer" },
  presetButtonActive: { background: "#dc2626", color: "#ffffff", borderColor: "#ef4444", fontWeight: 700 },
  subRow: { display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap", paddingTop: 10, borderTop: "1px solid #27272a" },
  filterItem: { display: "flex", alignItems: "center", gap: 8 },
  label: { color: "#71717a", fontSize: 11, fontWeight: 700 },
  select: { padding: "6px 10px", border: "1px solid #27272a", borderRadius: 6, outline: "none", background: "#09090b", color: "#f4f4f5", fontSize: 12 },
  dateInput: { padding: "5px 8px", border: "1px solid #27272a", borderRadius: 6, outline: "none", background: "#09090b", color: "#f4f4f5", fontSize: 12 },
};
