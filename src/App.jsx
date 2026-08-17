import { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import ProtectedRoute from "./routes/ProtectedRoute";
import LoginPage from "./pages/Login/LoginPage";
import Layout from "./components/Layout";
import { SearchProvider } from "./context/SearchContext.jsx";
import HomeRedirect from "./routes/HomeRedirect.jsx";

const ForgotPasswordPage = lazy(() => import("./pages/Login/ForgotPasswordPage"));
const ChangePasswordPage = lazy(() => import("./pages/Login/ChangePasswordPage"));
const DashboardPage = lazy(() => import("./components/DashboardPage"));
const TripsListPage = lazy(() => import("./components/TripsListPage"));
const TripDetailsPage = lazy(() => import("./components/TripDetailsPage"));
const NotificationsPage = lazy(() => import("./components/NotificationsPage"));
const NotificationsBellPage = lazy(() => import("./components/NotificationsBellPage"));
const UsersPage = lazy(() => import("./components/UsersPage"));
const StaffUsersPage = lazy(() => import("./components/StaffUsersPage"));
const ActivityLogPage = lazy(() => import("./components/ActivityLogPage"));
const SettingsPage = lazy(() => import("./components/SettingsPage"));
const RewardsPage = lazy(() => import("./components/RewardsPage"));
const ClientsPage = lazy(() => import("./components/ClientsPage"));
const SupportPage = lazy(() => import("./components/SupportPage"));
const DriversPage = lazy(() => import("./components/DriversPage"));
const BrokersPage = lazy(() => import("./components/BrokersPage"));
const CreateTripPage = lazy(() => import("./components/CreateTripPage"));
const NewTripFormPage = lazy(() => import("./components/NewTripFormPage"));
const ApprovalsPage = lazy(() => import("./components/ApprovalsPage"));
const AuthorizationsPage = lazy(() => import("./components/AuthorizationsPage"));
const PermissionsPage = lazy(() => import("./components/PermissionsPage"));
const SystemManagementPage = lazy(() => import("./components/SystemManagementPage"));
const AccountsPage = lazy(() => import("./components/accounts/AccountsPage"));
const DriverAccountsPage = lazy(() => import("./components/accounts/DriverAccountsPage"));
const AccountRequestsPage = lazy(() => import("./components/accounts/AccountRequestsPage"));
const ReportsPage = lazy(() => import("./components/ReportsPage"));
const EmployeeReportsPage = lazy(() => import("./components/EmployeeReportsPage"));
const EmployeeProfilePage = lazy(() => import("./components/EmployeeProfilePage"));
const ReviewsPage = lazy(() => import("./components/ReviewsPage"));
const ConversationsPage = lazy(() => import("./components/ConversationsPage"));
const NotFoundPage = lazy(() => import("./components/NotFoundPage"));
const ChangelogPage = lazy(() => import("./components/ChangelogPage"));

function PageFallback() {
  return (
    <div className="min-h-[40vh] flex items-center justify-center text-gray-400 text-sm gap-2" dir="rtl">
      <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24" aria-hidden>
        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
      </svg>
      جاري التحميل...
    </div>
  );
}

function LazyPage({ children }) {
  return <Suspense fallback={<PageFallback />}>{children}</Suspense>;
}

function AdminPage({ children }) {
  return (
    <ProtectedRoute>
      <SearchProvider>
        <Layout>
          <LazyPage>{children}</LazyPage>
        </Layout>
      </SearchProvider>
    </ProtectedRoute>
  );
}

export default function App() {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, "")}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/sign-in" element={<Navigate to="/login" replace />} />
        <Route
          path="/forgot-password"
          element={
            <LazyPage>
              <ForgotPasswordPage />
            </LazyPage>
          }
        />
        <Route
          path="/change-password"
          element={
            <ProtectedRoute>
              <LazyPage>
                <ChangePasswordPage />
              </LazyPage>
            </ProtectedRoute>
          }
        />
        <Route path="/" element={<HomeRedirect />} />

        <Route path="/dashboard" element={<AdminPage><DashboardPage /></AdminPage>} />
        <Route path="/trips" element={<AdminPage><TripsListPage /></AdminPage>} />
        <Route path="/trips/:tripId" element={<AdminPage><TripDetailsPage /></AdminPage>} />
        <Route path="/notifications" element={<AdminPage><NotificationsPage /></AdminPage>} />
        <Route path="/alerts" element={<AdminPage><NotificationsBellPage /></AdminPage>} />
        <Route path="/users" element={<AdminPage><StaffUsersPage /></AdminPage>} />
        <Route path="/accounts-users" element={<AdminPage><UsersPage /></AdminPage>} />
        <Route path="/reports" element={<Navigate to="/reports/accounts" replace />} />
        <Route path="/reports/accounts" element={<AdminPage><ReportsPage /></AdminPage>} />
        <Route path="/reports/employees" element={<AdminPage><EmployeeReportsPage /></AdminPage>} />
        <Route path="/employee-profile" element={<AdminPage><EmployeeProfilePage /></AdminPage>} />
        <Route path="/reviews" element={<AdminPage><ReviewsPage /></AdminPage>} />
        <Route path="/conversations" element={<AdminPage><ConversationsPage /></AdminPage>} />
        <Route path="/activity" element={<AdminPage><ActivityLogPage /></AdminPage>} />
        <Route path="/approvals" element={<AdminPage><ApprovalsPage /></AdminPage>} />
        <Route path="/authorizations" element={<AdminPage><AuthorizationsPage /></AdminPage>} />
        <Route path="/permissions" element={<AdminPage><PermissionsPage /></AdminPage>} />
        <Route path="/system" element={<AdminPage><SystemManagementPage /></AdminPage>} />
        <Route path="/accounts" element={<Navigate to="/accounts/drivers" replace />} />
        <Route path="/accounts/drivers" element={<AdminPage><DriverAccountsPage /></AdminPage>} />
        <Route path="/accounts/requests" element={<Navigate to="/accounts/requests/withdrawal" replace />} />
        <Route path="/accounts/requests/:type" element={<AdminPage><AccountRequestsPage /></AdminPage>} />
        <Route path="/accounts/:tab" element={<AdminPage><AccountsPage /></AdminPage>} />
        <Route path="/settings" element={<AdminPage><SettingsPage /></AdminPage>} />
        <Route path="/rewards" element={<AdminPage><RewardsPage /></AdminPage>} />
        <Route path="/clients" element={<AdminPage><ClientsPage /></AdminPage>} />
        <Route path="/support" element={<AdminPage><SupportPage /></AdminPage>} />
        <Route path="/drivers" element={<AdminPage><DriversPage /></AdminPage>} />
        <Route path="/drivers/:driverId" element={<AdminPage><DriversPage /></AdminPage>} />
        <Route path="/brokers" element={<AdminPage><BrokersPage /></AdminPage>} />
        <Route path="/create-trip" element={<AdminPage><CreateTripPage /></AdminPage>} />
        <Route path="/new-trip" element={<AdminPage><NewTripFormPage /></AdminPage>} />
        <Route path="/changelog" element={<AdminPage><ChangelogPage /></AdminPage>} />

        <Route
          path="*"
          element={
            <LazyPage>
              <NotFoundPage />
            </LazyPage>
          }
        />
      </Routes>
    </BrowserRouter>
  );
}
