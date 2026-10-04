import { Navigate, Route, Routes } from "react-router-dom";
import { useEffect } from "react";
import { useAuthStore } from "@/store/authStore";
import { useThemeStore } from "@/store/themeStore";
import { canAccessRoute, ROLE_HOME_PATH } from "@/auth/roleAccess";
import Navigation from "@/layout/Navigation";
import HagonAssistantWidget from "@/features/assistant/components/HagonAssistantWidget";
import Login from "@/pages/auth/Login";
import POS from "@/pages/sales/POS";
import Dashboard from "@/pages/dashboard/Dashboard";
import Invoicing from "@/pages/sales/Invoicing";
import StockMonitoring from "@/pages/inventory/StockMonitoring";
import Procurement from "@/pages/procurement/Procurement";
import Reports from "@/pages/finance/Reports";
import GRNManagement from "@/pages/inventory/GRNManagement";
import CashRegister from "@/pages/finance/CashRegister";
import Reconciliation from "@/pages/finance/Reconciliation";
import Customers from "@/pages/sales/Customers";
import ERPModule from "@/pages/erp/ERPModule";
import { FraudAnomalies, ManagersAdmin } from "@/pages/admin";

function ProtectedRoute({ children, path }: { children: React.ReactNode; path: string }) {
  const { token, user } = useAuthStore();
  if (!token) return <Navigate to="/login" replace />;
  if (!user) return <Navigate to="/login" replace />;

  const homePath = ROLE_HOME_PATH[user.role];
  if (!homePath) return <Navigate to="/login" replace />;
  if (!canAccessRoute(user.role, path)) return <Navigate to={homePath} replace />;

  return (
    <>
      <Navigation>{children}</Navigation>
      <HagonAssistantWidget />
    </>
  );
}

function RoleLandingRoute() {
  const { token, user } = useAuthStore();
  if (!token || !user) return <Navigate to="/login" replace />;
  return <Navigate to={ROLE_HOME_PATH[user.role] || "/login"} replace />;
}

export default function App() {
  const theme = useThemeStore((state) => state.theme);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/cash-register" element={<Navigate to="/register" replace />} />
      <Route path="/cashier-register" element={<Navigate to="/register" replace />} />
      <Route path="/grn-management" element={<Navigate to="/grn" replace />} />
      <Route path="/goods-received" element={<Navigate to="/grn" replace />} />
      <Route path="/goods-received-notes" element={<Navigate to="/grn" replace />} />
      <Route path="/grns" element={<Navigate to="/grn" replace />} />
      <Route path="/" element={<RoleLandingRoute />} />
      <Route path="/pos" element={<ProtectedRoute path="/pos"><POS /></ProtectedRoute>} />
      <Route
        path="/dashboard"
        element={
          <ProtectedRoute path="/dashboard">
            <Dashboard />
          </ProtectedRoute>
        }
      />
      <Route path="/erp/:module" element={<ProtectedRoute path="/erp"><ERPModule /></ProtectedRoute>} />
      <Route
        path="/invoices"
        element={
          <ProtectedRoute path="/invoices">
            <Invoicing />
          </ProtectedRoute>
        }
      />
      <Route
        path="/stock"
        element={
          <ProtectedRoute path="/stock">
            <StockMonitoring />
          </ProtectedRoute>
        }
      />
      <Route
        path="/grn"
        element={
          <ProtectedRoute path="/grn">
            <GRNManagement />
          </ProtectedRoute>
        }
      />
      <Route
        path="/register"
        element={
          <ProtectedRoute path="/register">
            <CashRegister />
          </ProtectedRoute>
        }
      />
      <Route
        path="/customers"
        element={
          <ProtectedRoute path="/customers">
            <Customers />
          </ProtectedRoute>
        }
      />
      <Route
        path="/reconciliation"
        element={
          <ProtectedRoute path="/reconciliation">
            <Reconciliation />
          </ProtectedRoute>
        }
      />
      <Route
        path="/procurement"
        element={
          <ProtectedRoute path="/procurement">
            <Procurement />
          </ProtectedRoute>
        }
      />
      <Route
        path="/reports"
        element={
          <ProtectedRoute path="/reports">
            <Reports />
          </ProtectedRoute>
        }
      />
      <Route
        path="/fraud-anomalies"
        element={
          <ProtectedRoute path="/fraud-anomalies">
            <FraudAnomalies />
          </ProtectedRoute>
        }
      />
      <Route
        path="/managers"
        element={
          <ProtectedRoute path="/managers">
            <ManagersAdmin />
          </ProtectedRoute>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
