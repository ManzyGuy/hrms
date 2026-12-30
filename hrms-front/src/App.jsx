import { Routes, Route, Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import AccessDenied from './components/AccessDenied.jsx';
import SignIn from './pages/SignIn.jsx';
import CompanySelect from './pages/CompanySelect.jsx';
import Shell from './layouts/Shell.jsx';
import Portal from './pages/Portal.jsx';
import Profile from './pages/Profile.jsx';
import TimeOff from './pages/TimeOff.jsx';
import Documents from './pages/Documents.jsx';
import Announcements from './pages/Announcements.jsx';
import Notifications from './pages/Notifications.jsx';
import HRDashboard from './pages/HRDashboard.jsx';
import HRApprovals from './pages/HRApprovals.jsx';
import HREmployees from './pages/HREmployees.jsx';
import HREmployeeForm from './pages/HREmployeeForm.jsx';
import HRLeaveReports from './pages/HRLeaveReports.jsx';
import HRLeaveAdmin from './pages/HRLeaveAdmin.jsx';
import HROrganisation from './pages/HROrganisation.jsx';
import HRAnnouncements from './pages/HRAnnouncements.jsx';
import HROnboardingTemplates from './pages/HROnboardingTemplates.jsx';
import HREmployeeLifecycle from './pages/HREmployeeLifecycle.jsx';

function RequireAuth() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-surface-container-low">
        <p className="font-body text-body-md text-on-surface-variant">Loading...</p>
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/" replace state={{ from: location }} />;
  }
  return <Outlet />;
}

function RequirePermission({ permission, children }) {
  const { permissions } = useAuth();
  const allowed = !permission || (permissions || []).includes(permission);
  return allowed ? children : <AccessDenied />;
}

function ProtectedLayout() {
  return <Shell><Outlet /></Shell>;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<SignIn />} />
      <Route element={<RequireAuth />}>
        <Route path="/company-select" element={<CompanySelect />} />
        <Route element={<ProtectedLayout />}>
          <Route path="/portal" element={<Portal />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/time-off" element={<TimeOff />} />
          <Route path="/documents" element={<Documents />} />
          <Route path="/announcements" element={<Announcements />} />
          <Route path="/notifications" element={<Notifications />} />
          <Route
            path="/hr/dashboard"
            element={<RequirePermission permission="reports.workforce"><HRDashboard /></RequirePermission>}
          />
          <Route
            path="/hr/approvals"
            element={<RequirePermission permission="approvals.read"><HRApprovals /></RequirePermission>}
          />
          <Route
            path="/hr/employees"
            element={<RequirePermission permission="employees.read"><HREmployees /></RequirePermission>}
          />
          <Route
            path="/hr/employees/new"
            element={<RequirePermission permission="employees.create"><HREmployeeForm /></RequirePermission>}
          />
          <Route
            path="/hr/employees/:publicId/edit"
            element={<RequirePermission permission="employees.update"><HREmployeeForm /></RequirePermission>}
          />
          <Route
            path="/hr/leave"
            element={<RequirePermission permission="leave.manage"><HRLeaveAdmin /></RequirePermission>}
          />
          <Route
            path="/hr/leave-reports"
            element={<RequirePermission permission="reports.leave"><HRLeaveReports /></RequirePermission>}
          />
          <Route
            path="/hr/organisation"
            element={<RequirePermission permission="organisation.read"><HROrganisation /></RequirePermission>}
          />
          <Route
            path="/hr/announcements"
            element={<RequirePermission permission="announcements.manage"><HRAnnouncements /></RequirePermission>}
          />
          <Route
            path="/hr/onboarding-templates"
            element={<RequirePermission permission="lifecycle.manage"><HROnboardingTemplates /></RequirePermission>}
          />
          <Route
            path="/hr/employees/:publicId/lifecycle"
            element={<RequirePermission permission="lifecycle.manage"><HREmployeeLifecycle /></RequirePermission>}
          />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
