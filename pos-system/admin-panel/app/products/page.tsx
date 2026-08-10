"use client";

import { FormEvent, useEffect, useState } from "react";
import AdminShell from "@/components/AdminShell";
import { api } from "@/lib/api";
import { formatMoney } from "@/lib/money";
import { Category, Product } from "@/types";

const emptyForm = {
  sku: "",
  name: "",
  category_id: "",
  price_cents: "",
  cost_cents: "",
  stock_qty: "",
  reorder_level: "",
};

export default function ProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

  useEffect(() => {
    loadAll();
  }, []);

  async function loadAll() {
    const [p, c] = await Promise.all([
      api.get<Product[]>("/products?all=true"),
      api.get<Category[]>("/categories"),
    ]);
    setProducts(p.data);
    setCategories(c.data);
  }

  function startCreate() {
    setEditingId(null);
    setForm(emptyForm);
    setShowForm(true);
    setError(null);
  }

  function startEdit(p: Product) {
    setEditingId(p.id);
    setForm({
      sku: p.sku,
      name: p.name,
      category_id: p.category_id || "",
      price_cents: String(p.price_cents / 100),
      cost_cents: String(p.cost_cents / 100),
      stock_qty: String(p.stock_qty),
      reorder_level: String(p.reorder_level),
    });
    setShowForm(true);
    setError(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const payload = {
      sku: form.sku,
      name: form.name,
      category_id: form.category_id || null,
      price_cents: Math.round(parseFloat(form.price_cents || "0") * 100),
      cost_cents: Math.round(parseFloat(form.cost_cents || "0") * 100),
      stock_qty: parseInt(form.stock_qty || "0", 10),
      reorder_level: parseInt(form.reorder_level || "0", 10),
    };
    try {
      if (editingId) {
        await api.put(`/products/${editingId}`, payload);
      } else {
        await api.post("/products", payload);
      }
      setShowForm(false);
      loadAll();
    } catch (err: any) {
      setError(err.response?.data?.error || "Save failed");
    }
  }

  async function handleDeactivate(id: string) {
    if (!confirm("Deactivate this product? It will no longer appear on the POS terminal.")) return;
    await api.delete(`/products/${id}`);
    loadAll();
  }

  return (
    <AdminShell>
      <div style={styles.headerRow}>
        <h1 style={styles.heading}>Products</h1>
        <button style={styles.primaryBtn} onClick={startCreate}>
          + Add product
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} style={styles.form}>
          <h2 style={styles.formTitle}>{editingId ? "Edit product" : "New product"}</h2>
          <div style={styles.formGrid}>
            <Field label="SKU">
              <input style={styles.input} value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} required />
            </Field>
            <Field label="Name">
              <input style={styles.input} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            </Field>
            <Field label="Category">
              <select style={styles.input} value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })}>
                <option value="">None</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </Field>
            <Field label="Price">
              <input style={styles.input} type="number" step="0.01" value={form.price_cents} onChange={(e) => setForm({ ...form, price_cents: e.target.value })} required />
            </Field>
            <Field label="Cost">
              <input style={styles.input} type="number" step="0.01" value={form.cost_cents} onChange={(e) => setForm({ ...form, cost_cents: e.target.value })} />
            </Field>
            <Field label="Stock qty">
              <input style={styles.input} type="number" value={form.stock_qty} onChange={(e) => setForm({ ...form, stock_qty: e.target.value })} />
            </Field>
            <Field label="Reorder level">
              <input style={styles.input} type="number" value={form.reorder_level} onChange={(e) => setForm({ ...form, reorder_level: e.target.value })} />
            </Field>
          </div>
          {error && <p style={styles.error}>{error}</p>}
          <div style={styles.formActions}>
            <button type="button" style={styles.secondaryBtn} onClick={() => setShowForm(false)}>Cancel</button>
            <button type="submit" style={styles.primaryBtn}>{editingId ? "Save changes" : "Create product"}</button>
          </div>
        </form>
      )}

      <div style={styles.panel}>
        <table>
          <thead>
            <tr>
              <th>SKU</th>
              <th>Name</th>
              <th>Price</th>
              <th>Stock</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {products.map((p) => (
              <tr key={p.id}>
                <td>{p.sku}</td>
                <td>{p.name}</td>
                <td>{formatMoney(p.price_cents)}</td>
                <td>{p.stock_qty}</td>
                <td>{p.active ? "Active" : "Inactive"}</td>
                <td style={{ display: "flex", gap: 8 }}>
                  <button style={styles.linkBtn} onClick={() => startEdit(p)}>Edit</button>
                  {p.active && (
                    <button style={{ ...styles.linkBtn, color: "#dc2626" }} onClick={() => handleDeactivate(p.id)}>
                      Deactivate
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AdminShell>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 13, fontWeight: 600 }}>
      {label}
      {children}
    </label>
  );
}

const styles: Record<string, React.CSSProperties> = {
  headerRow: { display: "flex", justifyContent: "space-between", alignItems: "center" },
  heading: { marginTop: 0 },
  primaryBtn: {
    padding: "10px 16px",
    borderRadius: 8,
    border: "none",
    background: "#0f172a",
    color: "#fff",
    fontWeight: 600,
    cursor: "pointer",
  },
  secondaryBtn: {
    padding: "10px 16px",
    borderRadius: 8,
    border: "1px solid #cbd5e1",
    background: "#fff",
    cursor: "pointer",
  },
  form: { background: "#fff", borderRadius: 12, padding: 20, marginBottom: 20 },
  formTitle: { marginTop: 0, fontSize: 15 },
  formGrid: { display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 14 },
  input: {
    padding: "9px 10px",
    borderRadius: 8,
    border: "1px solid #cbd5e1",
    fontSize: 14,
    fontWeight: 400,
  },
  formActions: { display: "flex", gap: 8, marginTop: 16, justifyContent: "flex-end" },
  error: { color: "#dc2626", fontSize: 13, marginTop: 10 },
  panel: { background: "#fff", borderRadius: 12, padding: 20 },
  linkBtn: { border: "none", background: "none", color: "#0f172a", cursor: "pointer", fontSize: 13, textDecoration: "underline", padding: 0 },
};
