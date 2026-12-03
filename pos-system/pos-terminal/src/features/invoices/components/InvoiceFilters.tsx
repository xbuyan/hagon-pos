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
          <Search size={16} color="var(--hagon-text-muted)" />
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
  container: {
    display: "flex",
    flexDirection: "column",
    gap: 13,
    padding: 16,
    border: "1px solid var(--hagon-border)",
    borderRadius: 8,
    background: "var(--hagon-surface-1)",
  },
  mainRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 14,
    flexWrap: "wrap",
  },
  searchBox: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    minWidth: 260,
    flex: 1,
    padding: "0 12px",
    border: "1px solid var(--hagon-border-strong)",
    borderRadius: 6,
    background: "var(--hagon-bg)",
  },
  searchInput: {
    width: "100%",
    padding: "10px 8px",
    border: "none",
    outline: "none",
    background: "transparent",
    color: "var(--hagon-text-main)",
    fontSize: 12.5,
  },
  presetGroup: {
    display: "flex",
    gap: 6,
    flexWrap: "wrap",
  },
  presetButton: {
    padding: "7px 11px",
    border: "1px solid var(--hagon-border)",
    borderRadius: 5,
    background: "var(--hagon-surface-2)",
    color: "var(--hagon-text-muted)",
    fontSize: 11,
    fontWeight: 650,
    cursor: "pointer",
  },
  presetButtonActive: {
    background: "var(--hagon-primary-soft)",
    color: "var(--hagon-primary)",
    borderColor: "var(--hagon-primary)",
    fontWeight: 800,
  },
  subRow: {
    display: "flex",
    alignItems: "center",
    gap: 18,
    flexWrap: "wrap",
    paddingTop: 12,
    borderTop: "1px solid var(--hagon-border)",
  },
  filterItem: {
    display: "flex",
    alignItems: "center",
    gap: 8,
  },
  label: {
    color: "var(--hagon-text-muted)",
    fontSize: 10.5,
    fontWeight: 750,
  },
  select: {
    padding: "7px 10px",
    border: "1px solid var(--hagon-border-strong)",
    borderRadius: 5,
    outline: "none",
    background: "var(--hagon-bg)",
    color: "var(--hagon-text-main)",
    fontSize: 11.5,
  },
  dateInput: {
    padding: "6px 8px",
    border: "1px solid var(--hagon-border-strong)",
    borderRadius: 5,
    outline: "none",
    background: "var(--hagon-bg)",
    color: "var(--hagon-text-main)",
    fontSize: 11.5,
  },
};
