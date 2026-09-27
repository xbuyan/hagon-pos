import { Navigate, Route, Routes } from "react-router-dom";
import { useEffect } from "react";
import { useAuthStore } from "@/store/authStore";
import { useThemeStore } from "@/store/themeStore";
import { canAccessRoute, ROLE_HOME_PATH } from "@/auth/roleAccess";
import Navigation from "@/components/Navigation";
import HagonAssistantWidget from "@/components/HagonAssistantWidget";
import Login from "@/pages/Login";
import POS from "@/pages/POS";
import Dashboard from "@/pages/Dashboard";
import Invoicing from "@/pages/Invoicing";
import StockMonitoring from "@/pages/StockMonitoring";
import ManagersAdmin from "@/pages/ManagersAdmin";
import Procurement from "@/pages/Procurement";
import Reports from "@/pages/Reports";
import GRNManagement from "@/pages/GRNManagement";
import CashRegister from "@/pages/CashRegister";
import Reconciliation from "@/pages/Reconciliation";
import Customers from "@/pages/Customers";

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
