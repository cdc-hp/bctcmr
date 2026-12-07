import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import Layout from "./components/Layout";
import { Spinner, ToastProvider } from "./components/ui";
import { AuthProvider, useAuth } from "./lib/auth";
import type { Role } from "./lib/types";
import AggregatePage from "./pages/AggregatePage";
import DashboardPage from "./pages/DashboardPage";
import LoginPage from "./pages/LoginPage";
import ReconcilePage from "./pages/ReconcilePage";
import ReportFormPage from "./pages/ReportFormPage";
import ReportsPage from "./pages/ReportsPage";
import TemplatesPage from "./pages/TemplatesPage";
import UnitsPage from "./pages/UnitsPage";
import UsersPage from "./pages/UsersPage";

function Guard({ roles, children }: { roles?: Role[]; children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <Spinner className="h-full" />;
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route element={<Guard><Layout /></Guard>}>
              <Route index element={<DashboardPage />} />
              <Route path="reports" element={<ReportsPage />} />
              <Route path="reports/:templateId/:period" element={<ReportFormPage />} />
              <Route path="aggregate" element={<Guard roles={["admin", "cdc"]}><AggregatePage /></Guard>} />
              <Route path="reconcile" element={<ReconcilePage />} />
              <Route path="templates" element={<Guard roles={["admin"]}><TemplatesPage /></Guard>} />
              <Route path="units" element={<Guard roles={["admin"]}><UnitsPage /></Guard>} />
              <Route path="users" element={<Guard roles={["admin"]}><UsersPage /></Guard>} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  );
}
