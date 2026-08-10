"use client";

import { FormEvent, useEffect, useState } from "react";
import AdminShell from "@/components/AdminShell";
import { api } from "@/lib/api";
import { User } from "@/types";

const emptyForm = { name: "", email: "", password: "", role: "manager" };

export default function ManagersPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadUsers();
  }, []);

  async function loadUsers() {
    const res = await api.get<User[]>("/users");
    setUsers(res.data);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api.post("/users", form);
      setShowForm(false);
      setForm(emptyForm);
      loadUsers();
    } catch (err: any) {
      setError(err.response?.data?.error || "Could not create account");
    }
  }

  async function toggleActive(u: User) {
    await api.patch(`/users/${u.id}/active`, { active: !u.active });
    loadUsers();
  }

  return (
    <AdminShell>
      <div style={styles.headerRow}>
        <h1 style={styles.heading}>Managers &amp; staff</h1>
        <button style={styles.primaryBtn} onClick={() => setShowForm(true)}>
          + Add account
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} style={styles.form}>
          <h2 style={styles.formTitle}>New staff account</h2>
          <div style={styles.formGrid}>
            <label style={styles.field}>
              Name
              <input style={styles.input} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            </label>
            <label style={styles.field}>
              Email
              <input style={styles.input} type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
            </label>
            <label style={styles.field}>
              Temporary password
              <input style={styles.input} type="password" minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
            </label>
            <label style={styles.field}>
              Role
              <select style={styles.input} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                <option value="manager">Manager (POS terminal)</option>
                <option value="admin">Admin (admin panel)</option>
              </select>
            </label>
          </div>
          {error && <p style={styles.error}>{error}</p>}
          <div style={styles.formActions}>
            <button type="button" style={styles.secondaryBtn} onClick={() => setShowForm(false)}>Cancel</button>
            <button type="submit" style={styles.primaryBtn}>Create account</button>
          </div>
        </form>
      )}

      <div style={styles.panel}>
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th>Role</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td>{u.name}</td>
                <td>{u.email}</td>
                <td style={{ textTransform: "capitalize" }}>{u.role}</td>
                <td>{u.active ? "Active" : "Disabled"}</td>
                <td>
                  <button style={styles.linkBtn} onClick={() => toggleActive(u)}>
                    {u.active ? "Disable" : "Re-enable"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AdminShell>
  );
}

const styles: Record<string, React.CSSProperties> = {
  headerRow: { display: "flex", justifyContent: "space-between", alignItems: "center" },
  heading: { marginTop: 0 },
  primaryBtn: { padding: "10px 16px", borderRadius: 8, border: "none", background: "#0f172a", color: "#fff", fontWeight: 600, cursor: "pointer" },
  secondaryBtn: { padding: "10px 16px", borderRadius: 8, border: "1px solid #cbd5e1", background: "#fff", cursor: "pointer" },
  form: { background: "#fff", borderRadius: 12, padding: 20, marginBottom: 20 },
  formTitle: { marginTop: 0, fontSize: 15 },
  formGrid: { display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 14 },
  field: { display: "flex", flexDirection: "column", gap: 4, fontSize: 13, fontWeight: 600 },
  input: { padding: "9px 10px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 14, fontWeight: 400 },
  formActions: { display: "flex", gap: 8, marginTop: 16, justifyContent: "flex-end" },
  error: { color: "#dc2626", fontSize: 13, marginTop: 10 },
  panel: { background: "#fff", borderRadius: 12, padding: 20 },
  linkBtn: { border: "none", background: "none", color: "#0f172a", cursor: "pointer", fontSize: 13, textDecoration: "underline", padding: 0 },
};
