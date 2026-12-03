import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Customer, Product, Sale } from "@/types";
import { DataService } from "@/api/dataService";
import { formatMoney } from "@/hooks/money";
import { useAuthStore } from "@/store/authStore";
import { Plus, Trash2, X } from "lucide-react";

interface InvoiceLine {
  product_id: string;
  quantity: number;
  unit_price_cents: number;
}

interface Props {
  onClose: () => void;
  onCreated: (sale: Sale) => void;
}

export default function CreateInvoiceModal({ onClose, onCreated }: Props) {
  const user = useAuthStore((state) => state.user);
  const canOverridePrices = user?.role === "admin" || user?.role === "manager";
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [lines, setLines] = useState<InvoiceLine[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [saveCustomerRecord, setSaveCustomerRecord] = useState(true);
  const [paymentMethod, setPaymentMethod] = useState<"cash" | "card" | "other">("cash");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function loadOptions() {
      try {
        const [productList, customerList] = await Promise.all([
          DataService.getProducts(false),
          DataService.getCustomers(),
        ]);
        if (!active) return;
        const stockedProducts = productList.filter((product) => product.active && product.stock_qty > 0);
        setProducts(stockedProducts);
        setCustomers(customerList);
        setLines(stockedProducts.length > 0 ? [{ product_id: stockedProducts[0].id, quantity: 1, unit_price_cents: stockedProducts[0].price_cents }] : []);
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : "Could not load products and customers.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadOptions();
    return () => { active = false; };
  }, []);

  const subtotalCents = lines.reduce((sum, line) => {
    return sum + line.unit_price_cents * line.quantity;
  }, 0);
  const taxCents = Math.round(subtotalCents * (0.16 / 1.16));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (!customerName.trim()) {
      setError("Enter the customer name for this invoice.");
      return;
    }
    if (!selectedCustomerId && saveCustomerRecord && !customerPhone.trim()) {
      setError("Enter a phone number to save this customer record, or disable customer registration.");
      return;
    }
    if (lines.length === 0 || lines.some((line) => line.quantity < 1)) {
      setError("Add at least one valid invoice item.");
      return;
    }
    if (lines.some((line) => !Number.isFinite(line.unit_price_cents) || line.unit_price_cents < 0)) {
      setError("Unit prices must be valid non-negative amounts.");
      return;
    }
    const unavailable = lines.find((line) => {
      const product = products.find((item) => item.id === line.product_id);
      return !product || line.quantity > product.stock_qty;
    });
    if (unavailable) {
      setError("An item quantity exceeds the available stock. Review the invoice lines.");
      return;
    }

    setSubmitting(true);
    try {
      if (!selectedCustomerId && saveCustomerRecord) {
        const existingCustomer = customers.find((customer) => customer.phone.trim() === customerPhone.trim());
        if (!existingCustomer) {
          const createdCustomer = await DataService.createCustomer({
            name: customerName.trim(),
            phone: customerPhone.trim(),
            email: customerEmail.trim() || undefined,
            credit_limit_cents: 0,
          });
          setCustomers((current) => [createdCustomer, ...current]);
          setSelectedCustomerId(createdCustomer.id);
        }
      }
      const sale = await DataService.createSale({
        items: lines.map(({ product_id, quantity, unit_price_cents }) => ({
          product_id,
          quantity,
          ...(canOverridePrices ? { unit_price_cents } : {}),
        })),
        payments: [{ method: paymentMethod, amount_cents: subtotalCents }],
        tax_cents: taxCents,
        customer_name: customerName.trim(),
        customer_phone: customerPhone.trim(),
        notes: "Customer invoice",
      });
      onCreated(sale);
    } catch (createError) {
      setError((createError as { response?: { data?: { error?: string } } }).response?.data?.error ?? (createError instanceof Error ? createError.message : "Could not create this invoice."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-overlay">
      <div style={styles.modalBox}>
        <div style={styles.modalHeader}>
          <div>
            <h2 style={styles.title}>Create Customer Invoice</h2>
            <div style={styles.subtitle}>Available quantities are shown in each product’s selling unit.</div>
          </div>
          <button type="button" style={styles.closeButton} onClick={onClose} aria-label="Close invoice form"><X size={18} /></button>
        </div>
        <form onSubmit={(event) => void submit(event)} style={styles.form}>
          {error && <div role="alert" style={styles.error}>{error}</div>}
          {loading ? <div style={styles.loading}>Loading stocked products and customers...</div> : <>
            <div style={styles.customerFields}>
              <label style={styles.field}>
                Existing customer
                <select style={styles.input} value={selectedCustomerId} onChange={(event) => {
                  const customer = customers.find((item) => item.id === event.target.value);
                  setSelectedCustomerId(event.target.value);
                  setCustomerName(customer?.name ?? "");
                  setCustomerPhone(customer?.phone ?? "");
                  setCustomerEmail(customer?.email ?? "");
                }}>
                  <option value="">New customer</option>
                  {customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name} · {customer.phone}</option>)}
                </select>
              </label>
              <label style={styles.field}>Customer name *<input style={styles.input} required value={customerName} onChange={(event) => { setSelectedCustomerId(""); setCustomerName(event.target.value); }} /></label>
              <label style={styles.field}>Phone<input style={styles.input} type="tel" value={customerPhone} onChange={(event) => { setSelectedCustomerId(""); setCustomerPhone(event.target.value); }} /></label>
              {!selectedCustomerId && <>
                <label style={styles.field}>Email<input style={styles.input} type="email" value={customerEmail} onChange={(event) => setCustomerEmail(event.target.value)} /></label>
                <label style={styles.registerCustomer}>
                  <input type="checkbox" checked={saveCustomerRecord} onChange={(event) => setSaveCustomerRecord(event.target.checked)} />
                  Save new customer to CRM when invoicing
                </label>
              </>}
              <label style={styles.field}>Payment method<select style={styles.input} value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value as "cash" | "card" | "other")}><option value="cash">Cash</option><option value="card">Card</option><option value="other">Other</option></select></label>
            </div>

            <div style={styles.linesHeader}>
              <strong>Invoice items</strong>
              <div style={styles.itemActions}>
                {user?.role === "admin" && <Link to="/stock" target="_blank" rel="noreferrer" style={styles.addProductLink}>Add product</Link>}
                <button type="button" style={styles.addButton} disabled={products.length === 0} onClick={() => setLines((current) => [...current, { product_id: products[0].id, quantity: 1, unit_price_cents: products[0].price_cents }])}><Plus size={14} /> Add item</button>
              </div>
            </div>
            {canOverridePrices && <div style={styles.pricingNote}>Set the customer charge per unit. Changes recalculate line, VAT and invoice totals.</div>}
            {products.length === 0 ? <div style={styles.empty}>No active products are currently in stock. Add the product to inventory and receive it before invoicing.</div> : lines.map((line, index) => {
              const product = products.find((item) => item.id === line.product_id);
              return <div key={`${index}-${line.product_id}`} style={styles.line}>
                <div style={styles.productSelection}>
                <select style={{ ...styles.input, minWidth: 0 }} value={line.product_id} onChange={(event) => {
                  const selected = products.find((item) => item.id === event.target.value);
                  setLines((current) => current.map((entry, i) => i === index ? { ...entry, product_id: event.target.value, quantity: 1, unit_price_cents: selected?.price_cents ?? 0 } : entry));
                }}>
                  {products.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.stock_qty} {item.unit || "pcs"} available</option>)}
                </select>
                <span style={styles.availability}>Available to invoice: {product?.stock_qty ?? 0} {product?.unit || "pcs"}</span>
                </div>
                <label style={styles.quantityField}>Qty ({product?.unit || "pcs"})<input aria-label={`Quantity (${product?.unit || "pcs"})`} style={styles.quantity} type="number" min="1" step="1" max={product?.stock_qty ?? 1} value={line.quantity} onChange={(event) => {
                  const requested = Math.max(1, Number.parseInt(event.target.value, 10) || 1);
                  setLines((current) => current.map((entry, i) => i === index ? { ...entry, quantity: Math.min(requested, product?.stock_qty ?? 1) } : entry));
                }} /></label>
                <input aria-label="Charge price per unit" title={canOverridePrices ? "Customer price per unit" : "Only managers or administrators can override catalog prices"} style={{ ...styles.quantity, ...(canOverridePrices ? {} : styles.readOnlyPrice) }} type="number" min="0" step="0.01" value={(line.unit_price_cents / 100).toFixed(2)} readOnly={!canOverridePrices} onChange={(event) => {
                  const cents = Math.max(0, Math.round(Number(event.target.value || 0) * 100));
                  setLines((current) => current.map((entry, i) => i === index ? { ...entry, unit_price_cents: cents } : entry));
                }} />
                <div style={styles.lineTotal}>{formatMoney(line.unit_price_cents * line.quantity)}</div>
                <button type="button" style={styles.removeButton} aria-label="Remove invoice item" onClick={() => setLines((current) => current.filter((_, i) => i !== index))}><Trash2 size={15} /></button>
              </div>;
            })}

            <div style={styles.totals}>
              <div style={styles.summaryRow}><span>Subtotal</span><strong>{formatMoney(subtotalCents)}</strong></div>
              <div style={styles.summaryRow}><span>VAT included (16%)</span><strong>{formatMoney(taxCents)}</strong></div>
              <div style={styles.grandTotal}><span>Total due</span><strong>{formatMoney(subtotalCents)}</strong></div>
            </div>
          </>}
          <div style={styles.footer}>
            <button type="button" style={styles.cancelButton} onClick={onClose}>Cancel</button>
            <button type="submit" style={styles.createButton} disabled={submitting || loading || lines.length === 0}>{submitting ? "Creating..." : "Create & Print Invoice"}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  modalBox: { width: "min(100%, 760px)", maxHeight: "92vh", display: "flex", flexDirection: "column", overflow: "hidden", border: "1px solid var(--hagon-border)", borderRadius: 12, background: "var(--hagon-surface-0)", color: "var(--hagon-text-main)" },
  modalHeader: { display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 14, padding: 20, borderBottom: "1px solid var(--hagon-border)", background: "var(--hagon-surface-1)" },
  title: { margin: 0, color: "var(--hagon-text-main)", fontSize: 18, fontWeight: 800 },
  subtitle: { marginTop: 5, color: "var(--hagon-text-muted)", fontSize: 12 },
  closeButton: { display: "grid", placeItems: "center", width: 32, height: 32, flexShrink: 0, border: "1px solid var(--hagon-border-strong)", borderRadius: 7, background: "var(--hagon-surface-3)", color: "var(--hagon-text-main)", cursor: "pointer" },
  form: { padding: 18, overflowY: "auto" },
  customerFields: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 12, marginBottom: 20 },
  registerCustomer: { display: "flex", alignItems: "center", gap: 7, color: "var(--hagon-text-muted)", fontSize: 11, fontWeight: 600 },
  field: { display: "flex", flexDirection: "column", gap: 6, color: "var(--hagon-text-muted)", fontSize: 11, fontWeight: 700 },
  input: { width: "100%", boxSizing: "border-box", padding: "9px 10px", border: "1px solid var(--hagon-border-strong)", borderRadius: 7, background: "var(--hagon-bg)", color: "var(--hagon-text-main)", fontSize: 12 },
  linesHeader: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 9, color: "var(--hagon-text-main)", fontSize: 13 },
  itemActions: { display: "flex", alignItems: "center", gap: 10 },
  addProductLink: { color: "var(--hagon-red-hover)", fontSize: 11, fontWeight: 700, textDecoration: "none" },
  addButton: { display: "inline-flex", alignItems: "center", gap: 5, padding: "7px 10px", border: "1px solid var(--hagon-border-strong)", borderRadius: 7, background: "var(--hagon-surface-3)", color: "var(--hagon-text-main)", fontSize: 11, fontWeight: 700, cursor: "pointer" },
  line: { display: "grid", gridTemplateColumns: "minmax(0, 1fr) 82px 100px 105px 32px", alignItems: "center", gap: 8, marginBottom: 8 },
  productSelection: { display: "grid", gap: 3, minWidth: 0 },
  availability: { color: "var(--hagon-text-muted)", fontSize: 10 },
  quantityField: { display: "grid", gap: 3, color: "var(--hagon-text-muted)", fontSize: 9.5, fontWeight: 700 },
  quantity: { width: "100%", minWidth: 0, padding: "9px 7px", border: "1px solid var(--hagon-border-strong)", borderRadius: 7, background: "var(--hagon-bg)", color: "var(--hagon-text-main)", fontSize: 12 },
  readOnlyPrice: { color: "var(--hagon-text-muted)", background: "var(--hagon-surface-2)" },
  lineTotal: { color: "var(--hagon-text-main)", fontSize: 12, textAlign: "right", fontVariantNumeric: "tabular-nums" },
  pricingNote: { margin: "-5px 0 8px", color: "var(--hagon-text-muted)", fontSize: 11 },
  removeButton: { display: "grid", placeItems: "center", width: 30, height: 30, border: "1px solid var(--hagon-border-strong)", borderRadius: 5, background: "transparent", color: "var(--hagon-red-hover)", cursor: "pointer" },
  empty: { padding: 18, border: "1px dashed var(--hagon-border-strong)", borderRadius: 6, color: "var(--hagon-text-muted)", textAlign: "center", fontSize: 12 },
  totals: { width: "min(100%, 320px)", margin: "18px 0 0 auto", display: "grid", gap: 8, color: "var(--hagon-text-muted)", fontSize: 12 },
  summaryRow: { display: "flex", justifyContent: "space-between", gap: 12 },
  grandTotal: { display: "flex", justifyContent: "space-between", gap: 12, paddingTop: 9, borderTop: "1px solid var(--hagon-border-strong)", color: "var(--hagon-text-pure)", fontSize: 14 },
  error: { marginBottom: 12, padding: 10, border: "1px solid rgba(239,68,68,.4)", borderRadius: 5, background: "rgba(127,29,29,.25)", color: "#fecaca", fontSize: 12 },
  loading: { padding: 24, color: "var(--hagon-text-muted)", textAlign: "center", fontSize: 13 },
  footer: { display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 18, paddingTop: 14, borderTop: "1px solid var(--hagon-border)" },
  cancelButton: { minHeight: 38, padding: "0 13px", border: "1px solid var(--hagon-border-strong)", borderRadius: 7, background: "var(--hagon-surface-3)", color: "var(--hagon-text-main)", fontSize: 12, fontWeight: 700, cursor: "pointer" },
  createButton: { display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 40, padding: "0 16px", border: "1px solid var(--hagon-red-hover)", borderRadius: 7, background: "var(--hagon-red)", color: "var(--hagon-text-pure)", fontSize: 12, fontWeight: 750, cursor: "pointer" },
};
