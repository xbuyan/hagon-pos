"use client";

import { RequireAdmin } from "@/lib/auth";
import Sidebar from "./Sidebar";

export default function AdminShell({ children }: { children: React.ReactNode }) {
  return (
    <RequireAdmin>
      <div style={{ display: "flex" }}>
        <Sidebar />
        <main style={{ flex: 1, padding: 28, maxHeight: "100vh", overflowY: "auto" }}>
          {children}
        </main>
      </div>
    </RequireAdmin>
  );
}
