"use client";

import { FormEvent, useEffect, useState } from "react";
import AdminShell from "@/components/AdminShell";
import { api } from "@/lib/api";
import { User } from "@/types";

type Role = {
  id: string;
  name: string;
  description?: string;
};

type Store = {
  id: string;
  name: string;
  location?: string;
  created_at?: string;
};

type CreateUserForm = {
  name: string;
  email: string;
  password: string;
  role_id: string;
  store_id: string;
};

const emptyForm: CreateUserForm = {
  name: "",
  email: "",
  password: "",
  role_id: "",
  store_id: "",
};

export default function ManagersPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [stores, setStores] = useState<Store[]>([]);

  const [showForm, setShowForm] = useState(false);

  const [form, setForm] = useState<CreateUserForm>(emptyForm);

  const [error, setError] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    try {
      await Promise.all([
        loadUsers(),
        loadRoles(),
        loadStores(),
      ]);
    } catch (err: any) {
      console.error(err);

      setError(
        err.response?.data?.error ||
          "Failed to load users, roles, or stores"
      );
    }
  }

  async function loadUsers() {
    const res = await api.get<User[]>("/users");

    setUsers(res.data);
  }

  async function loadRoles() {
    const res = await api.get<Role[]>("/users/roles");

    setRoles(res.data);
  }

  async function loadStores() {
    const res = await api.get<Store[]>("/users/stores");

    setStores(res.data);
  }

  function updateField(
    field: keyof CreateUserForm,
    value: string
  ) {
    setForm((previous) => ({
      ...previous,
      [field]: value,
    }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();

    setError(null);

    if (!form.name.trim()) {
      setError("Name is required");
      return;
    }

    if (!form.email.trim()) {
      setError("Email is required");
      return;
    }

    if (!form.password) {
      setError("Password is required");
      return;
    }

    if (form.password.length < 8) {
      setError("Password must be at least 8 characters");
      return;
    }

    if (!form.role_id) {
      setError("Please select a role");
      return;
    }

    if (!form.store_id) {
      setError("Please select a store");
      return;
    }

    try {
      setLoading(true);

      const payload = {
        name: form.name.trim(),
        email: form.email.trim(),
        password: form.password,
        role_id: form.role_id,
        store_id: form.store_id,
      };

      console.log("Creating user:", payload);

      await api.post("/users", payload);

      setShowForm(false);

      setForm(emptyForm);

      await loadUsers();
    } catch (err: any) {
      console.error(err);

      setError(
        err.response?.data?.error ||
          "Could not create account"
      );
    } finally {
      setLoading(false);
    }
  }

  async function toggleActive(u: User) {
    try {
      await api.patch(
        `/users/${u.id}/active`,
        {
          active: !u.active,
        }
      );

      await loadUsers();
    } catch (err: any) {
      setError(
        err.response?.data?.error ||
          "Could not update account"
      );
    }
  }

  function openCreateForm() {
    setError(null);

    setForm({
      ...emptyForm,

      // Automatically select the first available
      // role/store if they exist.
      role_id: roles[0]?.id || "",
      store_id: stores[0]?.id || "",
    });

    setShowForm(true);
  }

  function closeForm() {
    setShowForm(false);
    setForm(emptyForm);
    setError(null);
  }

  return (
    <AdminShell>
      <div style={styles.headerRow}>
        <h1 style={styles.heading}>
          Managers &amp; staff
        </h1>

        <button
          type="button"
          style={styles.primaryBtn}
          onClick={openCreateForm}
        >
          + Add account
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleSubmit}
          style={styles.form}
        >
          <h2 style={styles.formTitle}>
            New staff account
          </h2>

          <div style={styles.formGrid}>
            {/* NAME */}
            <label style={styles.field}>
              Name

              <input
                style={styles.input}
                type="text"
                value={form.name}
                onChange={(e) =>
                  updateField(
                    "name",
                    e.target.value
                  )
                }
                required
              />
            </label>

            {/* EMAIL */}
            <label style={styles.field}>
              Email

              <input
                style={styles.input}
                type="email"
                value={form.email}
                onChange={(e) =>
                  updateField(
                    "email",
                    e.target.value
                  )
                }
                required
              />
            </label>

            {/* PASSWORD */}
            <label style={styles.field}>
              Temporary password

              <input
                style={styles.input}
                type="password"
                minLength={8}
                value={form.password}
                onChange={(e) =>
                  updateField(
                    "password",
                    e.target.value
                  )
                }
                required
              />
            </label>

            {/* ROLE */}
            <label style={styles.field}>
              Role

              <select
                style={styles.input}
                value={form.role_id}
                onChange={(e) =>
                  updateField(
                    "role_id",
                    e.target.value
                  )
                }
                required
              >
                <option value="">
                  Select role
                </option>

                {roles.map((role) => (
                  <option
                    key={role.id}
                    value={role.id}
                  >
                    {role.name}
                  </option>
                ))}
              </select>
            </label>

            {/* STORE */}
            <label style={styles.field}>
              Store

              <select
                style={styles.input}
                value={form.store_id}
                onChange={(e) =>
                  updateField(
                    "store_id",
                    e.target.value
                  )
                }
                required
              >
                <option value="">
                  Select store
                </option>

                {stores.map((store) => (
                  <option
                    key={store.id}
                    value={store.id}
                  >
                    {store.name}
                    {store.location
                      ? ` - ${store.location}`
                      : ""}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {roles.length === 0 && (
            <p style={styles.warning}>
              No roles are available. Create roles
              before creating a staff account.
            </p>
          )}

          {stores.length === 0 && (
            <p style={styles.warning}>
              No stores are available. Create a store
              before creating a staff account.
            </p>
          )}

          {error && (
            <p style={styles.error}>
              {error}
            </p>
          )}

          <div style={styles.formActions}>
            <button
              type="button"
              style={styles.secondaryBtn}
              onClick={closeForm}
              disabled={loading}
            >
              Cancel
            </button>

            <button
              type="submit"
              style={styles.primaryBtn}
              disabled={
                loading ||
                roles.length === 0 ||
                stores.length === 0
              }
            >
              {loading
                ? "Creating..."
                : "Create account"}
            </button>
          </div>
        </form>
      )}

      <div style={styles.panel}>
        <table style={styles.table}>
          <thead>
            <tr>
              <th style={styles.th}>
                Name
              </th>

              <th style={styles.th}>
                Email
              </th>

              <th style={styles.th}>
                Role
              </th>

              <th style={styles.th}>
                Status
              </th>

              <th style={styles.th}></th>
            </tr>
          </thead>

          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td style={styles.td}>
                  {u.name}
                </td>

                <td style={styles.td}>
                  {u.email}
                </td>

                <td
                  style={{
                    ...styles.td,
                    textTransform:
                      "capitalize",
                  }}
                >
                  {u.role}
                </td>

                <td style={styles.td}>
                  {u.active
                    ? "Active"
                    : "Disabled"}
                </td>

                <td style={styles.td}>
                  <button
                    type="button"
                    style={styles.linkBtn}
                    onClick={() =>
                      toggleActive(u)
                    }
                  >
                    {u.active
                      ? "Disable"
                      : "Re-enable"}
                  </button>
                </td>
              </tr>
            ))}

            {users.length === 0 && (
              <tr>
                <td
                  colSpan={5}
                  style={styles.empty}
                >
                  No staff accounts found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </AdminShell>
  );
}

const styles: Record<
  string,
  React.CSSProperties
> = {
  headerRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  },

  heading: {
    marginTop: 0,
  },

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

  form: {
    background: "#fff",
    borderRadius: 12,
    padding: 20,
    marginBottom: 20,
  },

  formTitle: {
    marginTop: 0,
    fontSize: 15,
  },

  formGrid: {
    display: "grid",
    gridTemplateColumns:
      "repeat(2, 1fr)",
    gap: 14,
  },

  field: {
    display: "flex",
    flexDirection: "column",
    gap: 4,
    fontSize: 13,
    fontWeight: 600,
  },

  input: {
    padding: "9px 10px",
    borderRadius: 8,
    border: "1px solid #cbd5e1",
    fontSize: 14,
    fontWeight: 400,
    background: "#fff",
  },

  formActions: {
    display: "flex",
    gap: 8,
    marginTop: 16,
    justifyContent: "flex-end",
  },

  error: {
    color: "#dc2626",
    fontSize: 13,
    marginTop: 10,
  },

  warning: {
    color: "#92400e",
    background: "#fffbeb",
    border: "1px solid #fde68a",
    borderRadius: 8,
    padding: 10,
    fontSize: 13,
  },

  panel: {
    background: "#fff",
    borderRadius: 12,
    padding: 20,
    overflowX: "auto",
  },

  table: {
    width: "100%",
    borderCollapse: "collapse",
  },

  th: {
    textAlign: "left",
    padding: "10px",
    borderBottom: "1px solid #e2e8f0",
    fontSize: 13,
  },

  td: {
    padding: "12px 10px",
    borderBottom: "1px solid #f1f5f9",
    fontSize: 14,
  },

  linkBtn: {
    border: "none",
    background: "none",
    color: "#0f172a",
    cursor: "pointer",
    fontSize: 13,
    textDecoration: "underline",
    padding: 0,
  },

  empty: {
    textAlign: "center",
    padding: 30,
    color: "#64748b",
  },
};