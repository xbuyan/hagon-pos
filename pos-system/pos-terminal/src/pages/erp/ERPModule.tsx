import React, { useEffect, useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { api } from "@/api/client";
import { formatMoney } from "@/hooks/money";
import { getERPModule, type ERPField } from "@/erp/modules";
import QualityDashboard from "@/features/quality/components/QualityDashboard";
import { useAuthStore } from "@/store/authStore";
import { ArrowLeft, Plus, RefreshCw } from "lucide-react";

type Row = Record<string, unknown>;
type MaintenanceTab = "equipment" | "requests" | "work-orders" | "spare-parts" | "alerts" | "history";

const maintenanceTabs: { key: MaintenanceTab; label: string; endpoint: string }[] = [
  { key: "equipment", label: "Equipment", endpoint: "/maintenance/equipment" },
  { key: "requests", label: "Requests", endpoint: "/maintenance/requests" },
  { key: "work-orders", label: "Work Orders", endpoint: "/maintenance/work-orders" },
  { key: "spare-parts", label: "Spare Parts", endpoint: "/maintenance/spare-parts" },
  { key: "alerts", label: "Preventive Alerts", endpoint: "/maintenance/alerts" },
  { key: "history", label: "History", endpoint: "/maintenance/history" },
];

const maintenanceFields: Record<MaintenanceTab, ERPField[]> = {
  equipment: [
    { name: "name", label: "Equipment name", required: true },
    { name: "asset_type", label: "Asset type", type: "select", defaultValue: "machine", options: ["equipment", "machine", "vehicle"].map((value) => ({ value, label: value })) },
    { name: "category", label: "Category", defaultValue: "Equipment" },
    { name: "model", label: "Model" }, { name: "serial_number", label: "Serial number" },
    { name: "manufacturer", label: "Manufacturer" }, { name: "location", label: "Location" },
    { name: "assigned_to", label: "Assigned technician / team" },
    { name: "status", label: "Status", type: "select", defaultValue: "operational", options: ["operational", "maintenance", "downtime", "retired"].map((value) => ({ value, label: value })) },
    { name: "next_service_at", label: "Next preventive service", type: "datetime-local" },
    { name: "warranty_until", label: "Warranty end", type: "datetime-local" },
    { name: "notes", label: "Notes", type: "textarea" },
  ],
  requests: [
    { name: "equipment_id", label: "Equipment", type: "select", options: [] },
    { name: "title", label: "Request title", required: true },
    { name: "request_type", label: "Maintenance type", type: "select", required: true, defaultValue: "corrective", options: ["preventive", "corrective", "inspection"].map((value) => ({ value, label: value })) },
    { name: "priority", label: "Priority", type: "select", defaultValue: "medium", options: ["low", "medium", "high", "critical"].map((value) => ({ value, label: value })) },
    { name: "description", label: "Problem or service details", type: "textarea", required: true },
  ],
  "work-orders": [
    { name: "equipment_id", label: "Equipment", type: "select", required: true, options: [] },
    { name: "request_id", label: "Related request", type: "select", options: [] },
    { name: "work_type", label: "Work type", type: "select", required: true, defaultValue: "preventive", options: ["preventive", "corrective", "inspection"].map((value) => ({ value, label: value })) },
    { name: "technician", label: "Assigned technician" },
    { name: "priority", label: "Priority", type: "select", defaultValue: "medium", options: ["low", "medium", "high", "critical"].map((value) => ({ value, label: value })) },
    { name: "scheduled_for", label: "Scheduled for", type: "datetime-local" },
    { name: "notes", label: "Work instructions", type: "textarea" },
  ],
  "spare-parts": [
    { name: "equipment_id", label: "Equipment", type: "select", options: [] },
    { name: "name", label: "Part name", required: true }, { name: "part_number", label: "Part number" },
    { name: "qty_on_hand", label: "Quantity on hand", type: "number" },
    { name: "reorder_level", label: "Reorder level", type: "number" },
    { name: "unit_cost_cents", label: "Unit cost (cents)", type: "number" },
  ],
  alerts: [],
  history: [],
};

const maintenanceColumns: Record<MaintenanceTab, string[]> = {
  equipment: ["name", "asset_type", "category", "location", "assigned_to", "status", "next_service_at", "downtime_hours", "maintenance_cost_cents"],
  requests: ["title", "equipment_name", "request_type", "priority", "requested_by_name", "status", "requested_at"],
  "work-orders": ["equipment_name", "work_type", "technician", "priority", "status", "scheduled_for", "total_cost_cents"],
  "spare-parts": ["name", "part_number", "equipment_id", "qty_on_hand", "reorder_level", "unit_cost_cents"],
  alerts: ["name", "alert_type", "status", "next_service_at", "downtime_hours"],
  history: ["equipment_name", "action", "details", "created_at"],
};

function initialValues(fields: ERPField[]): Record<string, string> {
  return Object.fromEntries(fields.map((field) => [field.name, field.defaultValue ?? (field.type === "select" ? field.options?.[0]?.value ?? "" : "")]));
}

function buildPayload(fields: ERPField[], values: Record<string, string>): Row {
  const payload: Row = {};
  fields.forEach((field) => {
    const value = values[field.name] ?? "";
    if (field.type === "number") payload[field.name] = value === "" ? 0 : Number(value);
    else if (field.type === "datetime-local" && value) payload[field.name] = new Date(value).toISOString();
    else payload[field.name] = value;
  });
  return payload;
}

function displayValue(key: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "-";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number" && key.endsWith("_cents")) return formatMoney(value);
  if (typeof value === "string" && /_at$/.test(key)) {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) return date.toLocaleString();
  }
  return String(value);
}

function FieldControl({ field, value, onChange, options }: {
  field: ERPField;
  value: string;
  onChange: (value: string) => void;
  options?: { value: string; label: string }[];
}) {
  const controlStyle: React.CSSProperties = {
    width: "100%", boxSizing: "border-box", border: "1px solid var(--hagon-border-strong)", borderRadius: 6,
    background: "var(--hagon-bg)", color: "var(--hagon-text-main)", padding: "10px 11px", font: "inherit", fontSize: 13,
  };
  if (field.type === "select") {
    return <select style={controlStyle} required={field.required} value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">Choose...</option>
      {(options ?? field.options ?? []).map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}
    </select>;
  }
  if (field.type === "textarea") {
    return <textarea style={{ ...controlStyle, minHeight: 76, resize: "vertical" }} required={field.required} value={value} onChange={(event) => onChange(event.target.value)} />;
  }
  return <input style={controlStyle} type={field.type ?? "text"} required={field.required} min={field.type === "number" ? 0 : undefined} value={value} onChange={(event) => onChange(event.target.value)} />;
}

function RecordForm({ fields, onSubmit, submitting, values, setValues, submitLabel }: {
  fields: ERPField[];
  onSubmit: (event: React.FormEvent) => void;
  submitting: boolean;
  values: Record<string, string>;
  setValues: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  submitLabel: string;
}) {
  return <form onSubmit={onSubmit} style={styles.formGrid}>
    {fields.map((field) => <label key={field.name} style={styles.fieldLabel}>
      <span>{field.label}{field.required ? " *" : ""}</span>
      <FieldControl field={field} value={values[field.name] ?? ""} onChange={(value) => setValues((current) => ({ ...current, [field.name]: value }))} />
    </label>)}
    <div style={styles.formActions}><button type="submit" style={styles.primaryButton} disabled={submitting}><Plus size={15} />{submitting ? "Saving..." : submitLabel}</button></div>
  </form>;
}

function DataTable({ rows, columns, emptyLabel, actions }: {
  rows: Row[];
  columns: string[];
  emptyLabel: string;
  actions?: (row: Row) => React.ReactNode;
}) {
  return <div style={styles.tableWrap}>
    {rows.length === 0 ? <div style={styles.emptyState}>{emptyLabel}</div> : <table style={styles.table}>
      <thead><tr>{columns.map((column) => <th style={styles.th} key={column}>{column.replace(/_/g, " ")}</th>)}{actions && <th style={styles.th}>Action</th>}</tr></thead>
      <tbody>{rows.map((row, index) => <tr key={String(row.id ?? index)}>
        {columns.map((column) => <td style={styles.td} key={column}>{displayValue(column, row[column])}</td>)}
        {actions && <td style={styles.td}>{actions(row)}</td>}
      </tr>)}</tbody>
    </table>}
  </div>;
}

export default function ERPModule() {
  const { module: moduleKey } = useParams();
  const user = useAuthStore((state) => state.user);
  const module = getERPModule(moduleKey);
  if (!module) return <div style={styles.page}><div style={styles.error}>This ERP module is not available.</div><Link to="/erp/maintenance" style={styles.backLink}><ArrowLeft size={15} /> Back to ERP</Link></div>;
  if (!user || !module.roles.includes(user.role)) return <div style={styles.page}><div role="alert" style={styles.error}>Your role does not have access to this ERP module.</div><Link to="/erp/maintenance" style={styles.backLink}><ArrowLeft size={15} /> Back to ERP</Link></div>;
  if (module.key === "procurement") return <Navigate to="/procurement" replace />;
  if (module.key === "maintenance") return <MaintenanceWorkspace />;
  if (module.key === "quality") return <QualityDashboard />;
  return <GenericWorkspace key={module.key} module={module} />;
}

function GenericWorkspace({ module }: { module: NonNullable<ReturnType<typeof getERPModule>> }) {
  const userRole = useAuthStore((state) => state.user?.role);
  const canCreate = !module.createRoles || (!!userRole && module.createRoles.includes(userRole));
  const [rows, setRows] = useState<Row[]>([]);
  const [values, setValues] = useState(() => initialValues(module.fields));
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [paymentRun, setPaymentRun] = useState<Row | null>(null);
  const [paymentReference, setPaymentReference] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const response = await api.get<Row[]>(module.endpoint);
      setRows(Array.isArray(response.data) ? response.data : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load module records.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, [module.endpoint]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await api.post(module.endpoint, buildPayload(module.fields, values));
      setValues(initialValues(module.fields));
      setShowForm(false);
      await load();
    } catch (err) {
      const responseMessage = (err as { response?: { data?: { error?: string } } }).response?.data?.error;
      setError(responseMessage ?? (err instanceof Error ? err.message : "Could not save this record."));
    } finally {
      setSaving(false);
    }
  }

  async function updateEmployeeStatus(row: Row) {
    const status = row.status === "active" ? "on_leave" : "active";
    try {
      await api.patch(`/hr/${row.id}/status`, { status });
      await load();
    } catch (err) {
      setError((err as { response?: { data?: { error?: string } } }).response?.data?.error ?? "Could not update employee status.");
    }
  }

  async function approvePayrollRun(row: Row) {
    try {
      await api.patch(`/payroll/${row.id}/status`, { status: "approved" });
      await load();
    } catch (err) {
      setError((err as { response?: { data?: { error?: string } } }).response?.data?.error ?? "Could not approve this payroll run.");
    }
  }

  async function recordPayrollPayment(event: React.FormEvent) {
    event.preventDefault();
    if (!paymentRun) return;
    try {
      await api.patch(`/payroll/${paymentRun.id}/status`, { status: "paid", payment_reference: paymentReference.trim() });
      setPaymentRun(null);
      setPaymentReference("");
      await load();
    } catch (err) {
      setError((err as { response?: { data?: { error?: string } } }).response?.data?.error ?? "Could not record payroll payment.");
    }
  }

  const activeCount = rows.filter((row) => ["active", "approved", "posted", "running", "in_transit"].includes(String(row.status))).length;
  return <div style={styles.page}>
    <div style={styles.header}>
      <div><div style={styles.eyebrow}>ERP / {module.label}</div><h1 style={styles.title}>{module.label}</h1><p style={styles.subtitle}>{module.description}</p></div>
      <div style={styles.headerActions}><button type="button" style={styles.iconButton} title="Refresh records" onClick={() => void load()}><RefreshCw size={16} /></button>{canCreate && <button type="button" style={styles.primaryButton} onClick={() => setShowForm((current) => !current)}><Plus size={16} /> New record</button>}</div>
    </div>
    <div style={styles.metrics}>
      <Metric label="Records" value={rows.length} />
      <Metric label="Active / current" value={activeCount} tone="#34d399" />
      <Metric label="Latest entry" value={rows[0]?.created_at ? new Date(String(rows[0].created_at)).toLocaleDateString() : "-"} tone="#60a5fa" />
    </div>
    {error && <div role="alert" style={styles.error}>{error}</div>}
    {canCreate && showForm && <section style={styles.panel}><div style={styles.panelHeading}><div><h2 style={styles.sectionTitle}>Create {module.label.toLowerCase()} record</h2><p style={styles.sectionSubtitle}>Required fields are marked with an asterisk.</p></div></div><RecordForm fields={module.fields} values={values} setValues={setValues} submitting={saving} submitLabel="Save record" onSubmit={(event) => void submit(event)} /></section>}
    {paymentRun && <form onSubmit={(event) => void recordPayrollPayment(event)} style={styles.completePanel}>
      <div><h2 style={styles.sectionTitle}>Record payroll payment</h2><p style={styles.sectionSubtitle}>{String(paymentRun.employee)} · net {formatMoney(Number(paymentRun.net_cents ?? 0))}</p></div>
      <label style={styles.fieldLabel}>Payment reference<input style={styles.input} required value={paymentReference} onChange={(event) => setPaymentReference(event.target.value)} /></label>
      <button type="submit" style={styles.primaryButton}>Confirm payment</button>
      <button type="button" style={styles.secondaryButton} onClick={() => setPaymentRun(null)}>Cancel</button>
    </form>}
    <section style={styles.panel}><div style={styles.panelHeading}><div><h2 style={styles.sectionTitle}>Records</h2><p style={styles.sectionSubtitle}>{rows.length} records in this workspace</p></div></div>{loading ? <div style={styles.emptyState}>Loading records...</div> : <DataTable rows={rows} columns={module.columns} emptyLabel="No records yet. Create the first record to start this workspace." actions={module.key === "hr" ? (row) => <button type="button" style={styles.textAction} onClick={() => void updateEmployeeStatus(row)}>{row.status === "active" ? "Place on leave" : "Reactivate"}</button> : module.key === "payroll" ? (row) => row.status === "draft" ? <button type="button" style={styles.textAction} onClick={() => void approvePayrollRun(row)}>Approve</button> : row.status === "approved" ? <button type="button" style={styles.textAction} onClick={() => { setPaymentRun(row); setPaymentReference(""); }}>Record payment</button> : <span style={styles.muted}>Paid</span> : undefined} />}</section>
  </div>;
}

function MaintenanceWorkspace() {
  const [activeTab, setActiveTab] = useState<MaintenanceTab>("equipment");
  const [records, setRecords] = useState<Record<MaintenanceTab, Row[]>>({ equipment: [], requests: [], "work-orders": [], "spare-parts": [], alerts: [], history: [] });
  const [analytics, setAnalytics] = useState<Row>({});
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [values, setValues] = useState<Record<string, string>>(() => initialValues(maintenanceFields.equipment));
  const [finishingOrder, setFinishingOrder] = useState<Row | null>(null);
  const [labourCost, setLabourCost] = useState("0");
  const [partsCost, setPartsCost] = useState("0");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const [equipment, requests, workOrders, spareParts, alerts, history, summary] = await Promise.all([
        api.get<Row[]>("/maintenance/equipment"), api.get<Row[]>("/maintenance/requests"), api.get<Row[]>("/maintenance/work-orders"),
        api.get<Row[]>("/maintenance/spare-parts"), api.get<Row[]>("/maintenance/alerts"), api.get<Row[]>("/maintenance/history"), api.get<Row>("/maintenance/analytics"),
      ]);
      setRecords({ equipment: equipment.data, requests: requests.data, "work-orders": workOrders.data, "spare-parts": spareParts.data, alerts: alerts.data, history: history.data });
      setAnalytics(summary.data);
    } catch (err) {
      setError((err as { response?: { data?: { error?: string } } }).response?.data?.error ?? (err instanceof Error ? err.message : "Could not load maintenance data."));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, []);

  const activeFields = maintenanceFields[activeTab];
  const equipmentOptions = records.equipment.map((equipment) => ({ value: String(equipment.id), label: String(equipment.name) }));
  const requestOptions = records.requests.filter((request) => request.status === "open" || request.status === "approved").map((request) => ({ value: String(request.id), label: String(request.title) }));
  const fields = activeFields.map((field) => field.name === "equipment_id" ? { ...field, options: equipmentOptions } : field.name === "request_id" ? { ...field, options: requestOptions } : field);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    const endpoint = maintenanceTabs.find((tab) => tab.key === activeTab)?.endpoint;
    if (!endpoint) return;
    try {
      await api.post(endpoint, buildPayload(fields, values));
      setValues(initialValues(activeFields));
      setShowForm(false);
      await load();
    } catch (err) {
      setError((err as { response?: { data?: { error?: string } } }).response?.data?.error ?? (err instanceof Error ? err.message : "Could not save maintenance record."));
    } finally {
      setSaving(false);
    }
  }

  async function setEquipmentStatus(row: Row) {
    const nextStatus = row.status === "downtime" ? "operational" : "downtime";
    try {
      await api.patch(`/maintenance/equipment/${row.id}/status`, { status: nextStatus, downtime_hours: Number(row.downtime_hours ?? 0) });
      await load();
    } catch (err) {
      setError((err as { response?: { data?: { error?: string } } }).response?.data?.error ?? "Could not update equipment status.");
    }
  }

  async function completeWorkOrder(event: React.FormEvent) {
    event.preventDefault();
    if (!finishingOrder) return;
    try {
      await api.patch(`/maintenance/work-orders/${finishingOrder.id}`, { status: "completed", labour_cost_cents: Number(labourCost), parts_cost_cents: Number(partsCost) });
      setFinishingOrder(null);
      await load();
    } catch (err) {
      setError((err as { response?: { data?: { error?: string } } }).response?.data?.error ?? "Could not complete the work order.");
    }
  }

  const rowCount = records[activeTab].length;
  return <div style={styles.page}>
    <div style={styles.header}>
      <div><div style={styles.eyebrow}>ERP / Maintenance Management</div><h1 style={styles.title}>Maintenance Management</h1><p style={styles.subtitle}>Equipment, planned service, corrective work, parts, costs and downtime.</p></div>
      <div style={styles.headerActions}><button type="button" style={styles.iconButton} title="Refresh maintenance records" onClick={() => void load()}><RefreshCw size={16} /></button>{activeFields.length > 0 && <button type="button" style={styles.primaryButton} onClick={() => { setValues(initialValues(activeFields)); setShowForm((current) => !current); }}><Plus size={16} /> Add {maintenanceTabs.find((tab) => tab.key === activeTab)?.label.replace(/s$/, "")}</button>}</div>
    </div>
    <div style={styles.metrics}>
      <Metric label="Equipment" value={Number(analytics.total_equipment ?? 0)} />
      <Metric label="Operational" value={Number(analytics.operational ?? 0)} tone="#34d399" />
      <Metric label="Open requests" value={Number(analytics.open_requests ?? 0)} tone="#fbbf24" />
      <Metric label="Open work orders" value={Number(analytics.open_work_orders ?? 0)} tone="#60a5fa" />
      <Metric label="Downtime hours" value={Number(analytics.total_downtime_hours ?? 0)} tone="#fb7185" />
      <Metric label="Avg. maintenance cost" value={formatMoney(Number(analytics.average_maintenance_cost_cents ?? 0))} tone="#f97316" />
    </div>
    <section style={styles.panel}>
      <div style={styles.tabs} role="tablist" aria-label="Maintenance workspaces">{maintenanceTabs.map((tab) => <button key={tab.key} type="button" role="tab" aria-selected={activeTab === tab.key} style={{ ...styles.tab, ...(activeTab === tab.key ? styles.activeTab : {}) }} onClick={() => { setActiveTab(tab.key); setValues(initialValues(maintenanceFields[tab.key])); setShowForm(false); setFinishingOrder(null); }}>{tab.label}<span style={styles.tabCount}>{records[tab.key].length}</span></button>)}</div>
      {error && <div role="alert" style={styles.error}>{error}</div>}
      {showForm && <div style={styles.formPanel}><h2 style={styles.sectionTitle}>New {maintenanceTabs.find((tab) => tab.key === activeTab)?.label.toLowerCase().replace(/s$/, "")} record</h2><RecordForm fields={fields} values={values} setValues={setValues} submitting={saving} submitLabel="Save maintenance record" onSubmit={(event) => void submit(event)} /></div>}
      {finishingOrder && <form onSubmit={(event) => void completeWorkOrder(event)} style={styles.completePanel}><div><h2 style={styles.sectionTitle}>Complete work order</h2><p style={styles.sectionSubtitle}>{String(finishingOrder.equipment_name ?? "Equipment")} · enter final costs in cents.</p></div><label style={styles.fieldLabel}>Labour cost (cents)<input style={styles.input} type="number" min="0" value={labourCost} onChange={(event) => setLabourCost(event.target.value)} /></label><label style={styles.fieldLabel}>Parts cost (cents)<input style={styles.input} type="number" min="0" value={partsCost} onChange={(event) => setPartsCost(event.target.value)} /></label><button type="submit" style={styles.primaryButton}>Complete work order</button><button type="button" style={styles.secondaryButton} onClick={() => setFinishingOrder(null)}>Cancel</button></form>}
      <div style={styles.panelHeading}><div><h2 style={styles.sectionTitle}>{maintenanceTabs.find((tab) => tab.key === activeTab)?.label}</h2><p style={styles.sectionSubtitle}>{rowCount} records · preventive and corrective maintenance operations</p></div></div>
      {loading ? <div style={styles.emptyState}>Loading maintenance records...</div> : <DataTable rows={records[activeTab]} columns={maintenanceColumns[activeTab]} emptyLabel="No records in this maintenance workspace yet." actions={activeTab === "equipment" ? (row) => <button type="button" style={styles.textAction} onClick={() => void setEquipmentStatus(row)}>{row.status === "downtime" ? "Mark operational" : "Record downtime"}</button> : activeTab === "work-orders" ? (row) => row.status === "completed" || row.status === "cancelled" ? <span style={styles.muted}>Closed</span> : <button type="button" style={styles.textAction} onClick={() => { setFinishingOrder(row); setLabourCost("0"); setPartsCost("0"); }}>Complete</button> : undefined} />}
    </section>
  </div>;
}

function Metric({ label, value, tone = "var(--hagon-text-main)" }: { label: string; value: React.ReactNode; tone?: string }) {
  return <div style={styles.metric}><div style={styles.metricLabel}>{label}</div><div style={{ ...styles.metricValue, color: tone }}>{value}</div></div>;
}

const styles: Record<string, React.CSSProperties> = {
  page: { minHeight: "100vh", padding: 28, background: "var(--hagon-bg)", color: "var(--hagon-text-main)" },
  header: { display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 18, marginBottom: 22, flexWrap: "wrap" },
  eyebrow: { color: "var(--hagon-text-muted)", textTransform: "uppercase", fontSize: 11, fontWeight: 800, marginBottom: 8 },
  title: { margin: 0, color: "var(--hagon-text-pure)", fontSize: 28, fontWeight: 800 },
  subtitle: { margin: "8px 0 0", color: "var(--hagon-text-muted)", fontSize: 13, maxWidth: 640, lineHeight: 1.5 },
  headerActions: { display: "flex", alignItems: "center", gap: 8 },
  iconButton: { display: "grid", placeItems: "center", width: 38, height: 38, color: "var(--hagon-text-main)", background: "var(--hagon-surface-2)", border: "1px solid var(--hagon-border-strong)", borderRadius: 6, cursor: "pointer" },
  primaryButton: { display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 7, minHeight: 38, padding: "0 13px", border: "1px solid #b91c1c", borderRadius: 6, background: "var(--hagon-red)", color: "white", cursor: "pointer", fontWeight: 700, fontSize: 12 },
  secondaryButton: { display: "inline-flex", alignItems: "center", justifyContent: "center", minHeight: 38, padding: "0 13px", border: "1px solid var(--hagon-border-strong)", borderRadius: 6, background: "var(--hagon-surface-2)", color: "var(--hagon-text-main)", cursor: "pointer", fontWeight: 600, fontSize: 12 },
  metrics: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10, marginBottom: 18 },
  metric: { minHeight: 84, padding: "15px 16px", border: "1px solid var(--hagon-border)", borderRadius: 8, background: "var(--hagon-surface-1)" },
  metricLabel: { color: "var(--hagon-text-muted)", fontSize: 11, fontWeight: 700, textTransform: "uppercase" },
  metricValue: { marginTop: 9, fontSize: 23, fontWeight: 800, overflowWrap: "anywhere" },
  panel: { border: "1px solid var(--hagon-border)", borderRadius: 8, background: "var(--hagon-surface-1)", padding: 16, marginBottom: 16 },
  panelHeading: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, margin: "12px 0 14px" },
  sectionTitle: { margin: 0, fontSize: 16, fontWeight: 750, color: "var(--hagon-text-main)" },
  sectionSubtitle: { margin: "5px 0 0", color: "var(--hagon-text-muted)", fontSize: 12 },
  tabs: { display: "flex", gap: 4, overflowX: "auto", borderBottom: "1px solid var(--hagon-border)", margin: "-2px -2px 14px", paddingBottom: 8 },
  tab: { display: "inline-flex", alignItems: "center", gap: 7, flexShrink: 0, border: "1px solid transparent", borderRadius: 6, padding: "8px 10px", background: "transparent", color: "var(--hagon-text-muted)", font: "inherit", fontSize: 12, fontWeight: 700, cursor: "pointer" },
  activeTab: { color: "var(--hagon-text-main)", background: "var(--hagon-border)", borderColor: "var(--hagon-border-strong)" },
  tabCount: { color: "var(--hagon-text-muted)", fontSize: 10, fontVariantNumeric: "tabular-nums" },
  tableWrap: { width: "100%", overflowX: "auto" },
  table: { width: "100%", borderCollapse: "collapse", minWidth: 680, textAlign: "left" },
  th: { padding: "10px 12px", borderBottom: "1px solid var(--hagon-border-strong)", color: "var(--hagon-text-muted)", fontSize: 10, fontWeight: 800, textTransform: "uppercase", whiteSpace: "nowrap" },
  td: { padding: "12px", borderBottom: "1px solid var(--hagon-border)", color: "var(--hagon-text-main)", fontSize: 12, maxWidth: 280, overflowWrap: "anywhere" },
  emptyState: { padding: "28px 14px", textAlign: "center", color: "var(--hagon-text-muted)", fontSize: 13 },
  formPanel: { padding: 14, margin: "0 0 15px", border: "1px solid var(--hagon-border-strong)", borderRadius: 7, background: "var(--hagon-surface-2)" },
  formGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 12, marginTop: 14 },
  fieldLabel: { display: "flex", flexDirection: "column", gap: 6, color: "var(--hagon-text-main)", fontSize: 11, fontWeight: 700 },
  input: { width: "100%", boxSizing: "border-box", border: "1px solid var(--hagon-border-strong)", borderRadius: 6, background: "var(--hagon-bg)", color: "var(--hagon-text-main)", padding: "10px 11px", font: "inherit", fontSize: 13 },
  formActions: { display: "flex", alignItems: "flex-end", gridColumn: "1 / -1" },
  completePanel: { display: "flex", alignItems: "end", flexWrap: "wrap", gap: 12, padding: 14, margin: "0 0 14px", border: "1px solid var(--hagon-border-strong)", borderRadius: 7, background: "var(--hagon-surface-2)" },
  error: { padding: "10px 12px", marginBottom: 12, border: "1px solid rgba(239,68,68,.4)", borderRadius: 6, background: "rgba(127,29,29,.22)", color: "#fecaca", fontSize: 12 },
  textAction: { padding: "6px 8px", border: "1px solid var(--hagon-border-strong)", borderRadius: 5, background: "var(--hagon-border)", color: "var(--hagon-text-main)", fontSize: 11, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" },
  muted: { color: "var(--hagon-text-dark)", fontSize: 11 },
  backLink: { display: "inline-flex", alignItems: "center", gap: 7, color: "var(--hagon-text-main)", textDecoration: "none", fontSize: 13 },
};
