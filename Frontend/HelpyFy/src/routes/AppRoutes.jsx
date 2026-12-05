import { Routes, Route, Navigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";

// PUBLIC
import Login from "../pages/Login.jsx";
import Register from "../pages/Register.jsx";

// USER
import Dashboard from "../pages/Dashboard.jsx";
import CreateTicket from "../pages/CreateTicket.jsx";
import MyTickets from "../pages/MyTickets.jsx";
import UserAssetPage from "../pages/UserAssetPage.jsx";
import UserProfile from "../pages/UserProfile.jsx";
// ADMIN
import AdminTickets from "../pages/AdminTickets.jsx";
import AdminEmployeeMaster from "../pages/AdminEmployeeMaster.jsx";
import AdminAssets from "../pages/AdminAsset.jsx";
import AssetHistoryPage from "../pages/AssetHistory.jsx";
import AssetExcelUpload from "../pages/AssetUpload.jsx";
import AdminSoftwareDashboard from "../pages/AdminSoftwareDashboard.jsx";
import AssetStoreFiori from "../pages/AssetStoreFiori.jsx";
import PrinterUpload from "../pages/PrinterUpload.jsx";
import HhtUpload from "../pages/HhtUpload.jsx";
import LaptopUpload from "../pages/LaptopUpload.jsx";
import AdminDashboardFiori from "../pages/AdminDashboardFiori.jsx";
import AdminCompanyAccess from "../pages/AdminCompanyAccess.jsx"
import AdminTicketDashboard from "../pages/AdminTicketDashboard.jsx";
import ITSupportUsers from "../pages/itSupport/ItSupportUsers.jsx"
import ITSupportEmployeeView from "../pages/itSupport/ItSupportEmployeeView.jsx"
import CreateManualTicket from "../pages/itSupport/CreateManualTicket.jsx";
import TaskManagement from "../pages/TaskManger.jsx";
import AssetForms from "../pages/AssetForms.jsx"; // IT asset issuance / handover forms
import useAssetFormsAccess from "../hooks/UseAssetFormAccess.jsx";
import AdminRouteBoard from "../pages/AdminRouteBoard.jsx";
// LAYOUTS
import ProtectedRoute from "../components/ProtectedRoute.jsx";
import Layout from "../layouts/MainLayout.jsx";
import AdminLayout from "../layouts/AdminLayout.jsx";

/* =========================
   /admin entry + fallback
   HR goes straight to Employee Master, everyone else to the dashboard
========================= */
function AdminIndexRedirect() {
  const { user } = useAuth();
  return (
    <Navigate
      to={user?.role === "hr" ? "/admin/employees" : "/admin/dashboard"}
      replace
    />
  );
}

/* =========================
   Asset forms are only for the AQC company
========================= */
function AssetFormsGate() {
  const allowed = useAssetFormsAccess();
  return allowed ? <AssetForms /> : <Navigate to="/admin/dashboard" replace />;
}

export default function AppRoutes() {

  return (
    <Routes>

      {/* ================= PUBLIC ================= */}
      <Route path="/login" element={<Login />} />

      <Route path="/register" element={<Register />} />

      {/* ================= USER ROUTES ================= */}
      <Route element={<ProtectedRoute allowedRoles={["user", "hr"]} />}>

        <Route element={<Layout />}>

          <Route path="/" element={<Dashboard />} />

          <Route
            path="/dashboard"
            element={<Dashboard />}
          />

          <Route
            path="/create"
            element={<CreateTicket />}
          />

          <Route
            path="/tickets"
            element={<MyTickets />}
          />
          <Route
            path="/my-assets"
            element={<UserAssetPage />}
          />
          <Route
            path="/profile"
            element={<UserProfile />}
          />

        </Route>

      </Route>

      {/* ================= ADMIN ENTRY ================= */}
      <Route path="/admin" element={<AdminIndexRedirect />} />

      {/* ================= ADMIN + HR (shared pages) =================
          Only these two pages are open to HR */}
      <Route
        element={
          <ProtectedRoute
            allowedRoles={["super_admin", "company_admin", "it_support", "hr"]}
          />
        }
      >
        <Route element={<AdminLayout />}>
          <Route
            path="/admin/employees"
            element={<AdminEmployeeMaster />}
          />

          <Route
            path="/admin/assets/upload-excel"
            element={<AssetExcelUpload />}
          />
        </Route>
      </Route>

      {/* ================= TASKS (NEW) =================
          super_admin assigns, it_support works on their tasks */}
      <Route
        element={
          <ProtectedRoute allowedRoles={["super_admin", "it_support"]} />
        }
      >
        <Route element={<AdminLayout />}>
          <Route
            path="/admin/tasks"
            element={<TaskManagement />}
          />
        </Route>
      </Route>

      {/* ================= ADMIN ONLY (HR NOT ALLOWED) ================= */}
      <Route
        element={
          <ProtectedRoute
            allowedRoles={["super_admin", "company_admin", "it_support"]}
          />
        }
      >
        <Route element={<AdminLayout />}>

          {/* DASHBOARD */}
          <Route
            path="/admin/dashboard"
            element={<AdminDashboardFiori />}
          />

          {/* TICKETS */}
          <Route
            path="/admin/tickets"
            element={<AdminTickets />}
          />
          <Route path="/admin/ticket-dashboard" element={<AdminTicketDashboard />} />

          <Route
            path="/admin/assets"
            element={<AdminAssets />}
          />
          <Route
            path="/admin/routes"
            element={<AdminRouteBoard />}
          />
          <Route
            path="/admin/assets/history"
            element={<AssetHistoryPage />}
          />

          {/* ASSET FORMS (issuance MD/IT/FM/08 + handover MD/IT/FM/09) */}
          <Route
            path="/admin/assets/forms"
            element={<AssetFormsGate />}
          />

          <Route
            path="/admin/software-dashboard"
            element={<AdminSoftwareDashboard />}
          />

          <Route
            path="/admin/assets/fiori"
            element={<AssetStoreFiori />}
          />

          <Route
            path="/admin/assets/upload-laptop"
            element={<LaptopUpload />}
          />
          <Route
            path="/admin/assets/upload-printer"
            element={<PrinterUpload />}
          />
          <Route
            path="/admin/assets/upload-hht"
            element={<HhtUpload />}
          />
          <Route
            path="/admin/company-access"
            element={<AdminCompanyAccess />}
          />
          <Route
            path="/admin/it-support-users"
            element={<ITSupportUsers />}
          />
          <Route
            path="/admin/it-support/employees"
            element={<ITSupportEmployeeView />}
          />
          <Route
            path="/admin/it-support/create-ticket"
            element={<CreateManualTicket />}
          />
        </Route>
      </Route>


      {/* ================= FALLBACK ================= */}
      <Route
        path="/admin/*"
        element={<AdminIndexRedirect />}
      />
      <Route
        path="*"
        element={<Navigate to="/" replace />}
      />

    </Routes>
  );
}